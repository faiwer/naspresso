use std::{
    fs,
    io::{BufRead, BufReader, Cursor, Read, Seek},
    panic,
    path::Path,
    thread::{self, ScopedJoinHandle},
};

use fast_image_resize::{PixelType, Resizer, images::Image};
use image::{DynamicImage, ImageDecoder, ImageError, ImageFormat, ImageReader};

use super::{
    PreviewError, PreviewSize,
    resize::{fit, image_size, pixels, proportional, resize, rgb},
};
use crate::{
    av1,
    gain_map::GainMapMetadata,
    heif::{
        avif::{self, ColorSpace},
        decode::{decode as decode_heif, decode_gain_mapped as decode_gain_mapped_heif},
    },
    jpeg::{
        self,
        decode::{Jpeg, decode as decode_jpeg},
        mpf::find_gain_map,
    },
    jxl::{
        decode::{decode_pq as decode_jxl_pq, decode_sdr as decode_jxl_sdr, unpack_jpeg},
        gain_map::decode_gain_mapped,
    },
    metadata::Hdr,
    pq,
    probe::{self, Probe, probe_file, probe_reader},
};

/// What the `image` crate is built to decode.
const DECODABLE: [&str; 6] = [
    "image/bmp",
    "image/gif",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/webp",
];

/// AVIF previews of one image, one per size.
pub struct Rendered {
    avifs: Vec<(PreviewSize, Vec<u8>)>,
}

impl Rendered {
    pub fn new(avifs: Vec<(PreviewSize, Vec<u8>)>) -> Self {
        Self { avifs }
    }

    pub fn avifs(&self) -> impl Iterator<Item = (PreviewSize, &[u8])> {
        self.avifs
            .iter()
            .map(|(size, avif)| (*size, avif.as_slice()))
    }

    pub fn avif(&self, size: PreviewSize) -> Option<&[u8]> {
        self.avifs()
            .find_map(|(candidate, avif)| (candidate == size).then_some(avif))
    }
}

/// Previews of every size from the image at `path`, at AVIF `quality`
/// `1..=100` and `speed` `1..=10`, slowest to fastest. Blocks: decoding and
/// encoding are CPU-bound.
pub fn render(path: &Path, quality: f32, speed: u8) -> Result<Rendered, PreviewError> {
    let Some(probe) = probe_file(path)? else {
        return Err(PreviewError::UnsupportedFormat("application/octet-stream"));
    };
    render_probed(&probe, &fs::read(path)?, quality, speed)
}

/// [`render`] for an image already open at the start of `reader`. `name`
/// supplies the extension and is not opened.
pub fn render_reader<R: Read + Seek>(
    name: &Path,
    mut reader: R,
    quality: f32,
    speed: u8,
) -> Result<Rendered, PreviewError> {
    let mut bytes = Vec::new();
    reader.read_to_end(&mut bytes)?;
    let mut buffered = BufReader::with_capacity(probe::SNIFF_LEN, Cursor::new(&bytes));
    let Some(probe) = probe_reader(name, &mut buffered)? else {
        return Err(PreviewError::UnsupportedFormat("application/octet-stream"));
    };
    render_probed(&probe, &bytes, quality, speed)
}

/// Thumbnail pyramid: keys are `PreviewSize` 512, 256, 128 (largest first).
/// `fit` is longest-side and does not upscale.
fn render_probed(
    probe: &Probe,
    bytes: &[u8],
    quality: f32,
    speed: u8,
) -> Result<Rendered, PreviewError> {
    Ok(Rendered::new(render_at(
        probe,
        bytes,
        quality,
        speed,
        &PreviewSize::DESCENDING,
        |width, height, size| fit(width, height, size.px()),
    )?))
}

/// One AVIF for peek: same decode / HDR / encode as preview, but one size.
///
/// The key is a dummy `()`. Peek's only size policy is `fit` (a box, not a
/// longest-side thumbnail).
pub(super) fn render_fitted(
    probe: &Probe,
    bytes: &[u8],
    quality: f32,
    speed: u8,
    fit: impl Fn(u32, u32) -> (u32, u32),
) -> Result<Vec<u8>, PreviewError> {
    one_avif(render_at(
        probe,
        bytes,
        quality,
        speed,
        &[()],
        |width, height, _| fit(width, height),
    )?)
}

/// Shared decode → resize → AVIF path for preview and peek.
///
/// Each `K` is only a label for an output (preview: `PreviewSize`; peek: `()`).
/// Pixel size comes from `fit(source_width, source_height, key) → (u32, u32)`.
fn render_at<K: Copy>(
    probe: &Probe,
    bytes: &[u8],
    quality: f32,
    speed: u8,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Vec<(K, Vec<u8>)>, PreviewError> {
    let hdr = probe.image.map(|image| image.hdr);
    match probe.mime {
        "image/jxl" => render_jxl_at(bytes, hdr, quality, speed, keys, fit),
        "image/avif" | "image/heif" | "image/heic" => {
            render_heif_at(bytes, hdr, quality, speed, keys, fit)
        }
        "image/jpeg" if hdr == Some(Hdr::GainMap) => {
            render_gain_mapped_jpeg_at(bytes, quality, speed, keys, fit)
        }
        mime if !DECODABLE.contains(&mime) => Err(PreviewError::UnsupportedFormat(mime)),
        _ => {
            match hdr {
                Some(Hdr::None) | None => {}
                Some(_) => return Err(PreviewError::HdrUnsupported),
            }
            let (image, icc) = decode(ImageReader::new(Cursor::new(bytes)).with_guessed_format()?)?;
            encode_stills(
                pyramid(sdr_pixels(image)?, keys, fit)?,
                &Coding::Sdr(ColorSpace::from_icc(icc)),
                quality,
                speed,
            )
        }
    }
}

/// `image` crate pixels as a fast_image_resize buffer: RGB, or RGBA when
/// there is a real alpha channel (then [`split_alpha`] will peel it off).
fn sdr_pixels(image: DynamicImage) -> Result<Image<'static>, PreviewError> {
    if image.color().has_alpha() {
        let size = image_size(&image);
        pixels(image.into_rgba8().into_raw(), size, PixelType::U8x4)
    } else {
        rgb(image)
    }
}

/// Pixel coding of a still that has no gain map. Picks `av1::encode` vs
/// `encode_pq`, and `avif::write_sdr` vs `write_pq`.
enum Coding {
    /// 8-bit, in this color space.
    Sdr(ColorSpace),
    /// 16-bit BT.2100 PQ.
    Pq,
}

/// One AVIF file per still.
///
/// Color and alpha are encoded separately to AV1 (not to two AVIFs). After
/// both bitstreams are ready, `avif::write_sdr` / `write_pq` muxes them into
/// one file. Every size's encode runs at once because each one only keeps a
/// core or two busy.
fn encode_stills<K: Copy>(
    scaled: Vec<(K, Image<'static>)>,
    coding: &Coding,
    quality: f32,
    speed: u8,
) -> Result<Vec<(K, Vec<u8>)>, PreviewError> {
    let scaled: Vec<_> = scaled
        .into_iter()
        .map(|(key, image)| Ok((key, split_alpha(image)?)))
        .collect::<Result<_, PreviewError>>()?;
    // Edges show alpha artifacts more than color ones, so alpha gets more bits, as in ravif.
    let alpha_quality = (quality + 100.) / 2.;
    // Each small encode keeps only a core or two busy, so all of them run at once.
    thread::scope(|scope| {
        let encodes: Vec<_> = scaled
            .iter()
            .map(|(key, (color, alpha))| {
                let color = scope.spawn(|| match coding {
                    Coding::Sdr(_) => av1::encode(color, quality, speed),
                    Coding::Pq => av1::encode_pq(color, quality, speed),
                });
                let alpha = alpha.as_ref().map(|alpha| {
                    scope.spawn(move || av1::encode_alpha(alpha, alpha_quality, speed))
                });
                (*key, color, alpha)
            })
            .collect();
        encodes
            .into_iter()
            .map(|(key, color, alpha)| {
                let (color, alpha) = (join(color)?, alpha.map(join).transpose()?);
                let avif = match coding {
                    Coding::Sdr(space) => avif::write_sdr(&color, alpha.as_ref(), space),
                    Coding::Pq => avif::write_pq(&color, alpha.as_ref()),
                };
                Ok((key, avif))
            })
            .collect()
    })
}

/// Split RGBA into RGB + alpha. AVIF stores those as two planes, so they
/// have to be separate before AV1 encode.
fn split_alpha(
    image: Image<'static>,
) -> Result<(Image<'static>, Option<Image<'static>>), PreviewError> {
    let (sample_len, color_type, alpha_type) = match image.pixel_type() {
        PixelType::U8x4 => (1, PixelType::U8x3, PixelType::U8),
        PixelType::U16x4 => (2, PixelType::U16x3, PixelType::U16),
        _ => return Ok((image, None)),
    };
    let size = (image.width(), image.height());
    let pixel_count = image.width() as usize * image.height() as usize;
    let mut color = Vec::with_capacity(pixel_count * 3 * sample_len);
    let mut alpha = Vec::with_capacity(pixel_count * sample_len);
    for px in image.buffer().chunks_exact(4 * sample_len) {
        color.extend_from_slice(&px[..3 * sample_len]);
        alpha.extend_from_slice(&px[3 * sample_len..]);
    }
    Ok((
        pixels(color, size, color_type)?,
        Some(pixels(alpha, size, alpha_type)?),
    ))
}

/// How a HEIF/AVIF was decoded. PQ/HLG stay in the file's own transfer
/// until after the first resize; converting the full-size image is much
/// more work.
enum HeifPixels {
    /// 16-bit, still in `primaries`/`transfer`. Resize, then convert to PQ.
    Transfer {
        image: Image<'static>,
        primaries: u16,
        transfer: u16,
    },
    /// 8-bit, no HDR.
    Sdr {
        image: Image<'static>,
        color: ColorSpace,
    },
    /// Photo + gain-map plane. The map is often a smaller image than the
    /// base, so resize must keep them in proportion ([`pyramid_pair`]).
    GainMapped {
        base: Image<'static>,
        map: Image<'static>,
        metadata: GainMapMetadata,
        color: ColorSpace,
    },
}

/// Decode HEIF/AVIF pixels. No resize here: the caller pyramids, then
/// encodes to AVIF. `GainMap` / `Unknown` try the map; no usable map (Apple
/// aux without MakerNote headroom) falls back to SDR.
fn heif_pixels(file: &[u8], hdr: Option<Hdr>) -> Result<HeifPixels, PreviewError> {
    match hdr {
        Some(Hdr::Pq | Hdr::Hlg) => {
            let decoded = decode_heif(file, true)?;
            let ColorSpace::Cicp {
                primaries,
                transfer,
            } = decoded.color
            else {
                return Err(PreviewError::HdrUnsupported);
            };
            Ok(HeifPixels::Transfer {
                image: decoded.image,
                primaries,
                transfer,
            })
        }
        Some(Hdr::GainMap | Hdr::Unknown) if let Some(decoded) = decode_gain_mapped_heif(file)? => {
            Ok(HeifPixels::GainMapped {
                base: decoded.base,
                map: decoded.gain_map,
                metadata: decoded.metadata,
                color: decoded.color,
            })
        }
        Some(Hdr::None | Hdr::GainMap | Hdr::Unknown) | None => {
            let decoded = decode_heif(file, false)?;
            Ok(HeifPixels::Sdr {
                image: decoded.image,
                color: decoded.color,
            })
        }
    }
}

/// How a JXL was decoded.
enum JxlPixels {
    /// The JXL is a packed JPEG. Probe cannot see inside it, so JPEG
    /// decode (including a possible MPF gain map) happens next.
    Jpeg(Vec<u8>),
    /// 16-bit BT.2100 PQ (HLG is converted to PQ in the decoder).
    Pq(Image<'static>),
    Sdr {
        image: Image<'static>,
        icc: Option<Vec<u8>>,
    },
    GainMapped {
        base: Image<'static>,
        map: Image<'static>,
        metadata: GainMapMetadata,
        color: ColorSpace,
    },
}

/// Decode JXL pixels. For JXL, `Hdr::Unknown` is a packed JPEG (the gain map
/// would be inside it).
fn jxl_pixels(file: &[u8], hdr: Option<Hdr>) -> Result<JxlPixels, PreviewError> {
    match hdr {
        Some(Hdr::Unknown) => Ok(JxlPixels::Jpeg(unpack_jpeg(file)?)),
        Some(Hdr::Pq | Hdr::Hlg) => Ok(JxlPixels::Pq(decode_jxl_pq(file)?)),
        Some(Hdr::None) | None => {
            let (image, icc) = decode_jxl_sdr(file)?;
            Ok(JxlPixels::Sdr { image, icc })
        }
        Some(Hdr::GainMap) => {
            let decoded = decode_gain_mapped(file)?;
            Ok(JxlPixels::GainMapped {
                base: decoded.base,
                map: decoded.gain_map,
                metadata: decoded.metadata,
                color: ColorSpace::Icc(decoded.icc),
            })
        }
    }
}

/// The AVIF from a one-key [`render_at`]. Peek always passes `&[()]`, so
/// there is exactly one. Preview never calls this.
fn one_avif<K>(mut avifs: Vec<(K, Vec<u8>)>) -> Result<Vec<u8>, PreviewError> {
    Ok(avifs.pop().expect("at least one size").1)
}

/// HEIF/AVIF → one AVIF per key.
///
/// SDR and PQ/HLG go through [`pyramid`] then [`encode_stills`]. A gain map
/// goes through [`pyramid_pair`] then [`encode_pairs`] so the two planes
/// stay aligned. PQ conversion waits until after the first downsample.
fn render_heif_at<K: Copy>(
    file: &[u8],
    hdr: Option<Hdr>,
    quality: f32,
    speed: u8,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Vec<(K, Vec<u8>)>, PreviewError> {
    match heif_pixels(file, hdr)? {
        HeifPixels::Transfer {
            image,
            primaries,
            transfer,
        } => {
            // Convert after the first size: the full image is much more work.
            let image = pq_after_scale(image, primaries, transfer, |image| {
                first_fit(image, keys, &fit)
            })?;
            encode_stills(pyramid(image, keys, &fit)?, &Coding::Pq, quality, speed)
        }
        HeifPixels::GainMapped {
            base,
            map,
            metadata,
            color,
        } => encode_pairs(
            pyramid_pair(base, map, keys, &fit)?,
            &metadata,
            &color,
            quality,
            speed,
        ),
        HeifPixels::Sdr { image, color } => encode_stills(
            pyramid(image, keys, &fit)?,
            &Coding::Sdr(color),
            quality,
            speed,
        ),
    }
}

/// JXL → one AVIF per key. A packed JPEG is handed to [`render_jpeg_at`]
/// because the JPEG, not the JXL wrapper, knows about gain maps.
fn render_jxl_at<K: Copy>(
    file: &[u8],
    hdr: Option<Hdr>,
    quality: f32,
    speed: u8,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Vec<(K, Vec<u8>)>, PreviewError> {
    match jxl_pixels(file, hdr)? {
        JxlPixels::Jpeg(jpeg) => render_jpeg_at(&jpeg, quality, speed, keys, fit),
        JxlPixels::Pq(image) => {
            encode_stills(pyramid(image, keys, &fit)?, &Coding::Pq, quality, speed)
        }
        JxlPixels::Sdr { image, icc } => encode_stills(
            pyramid(image, keys, &fit)?,
            &Coding::Sdr(ColorSpace::from_icc(icc)),
            quality,
            speed,
        ),
        JxlPixels::GainMapped {
            base,
            map,
            metadata,
            color,
        } => encode_pairs(
            pyramid_pair(base, map, keys, &fit)?,
            &metadata,
            &color,
            quality,
            speed,
        ),
    }
}

/// JPEG bytes, usually from a JXL that was just a packed JPEG.
///
/// Re-probes because that JPEG may itself have an MPF gain map. A normal
/// `image/jpeg` file with a gain map is handled in [`render_at`] directly.
fn render_jpeg_at<K: Copy>(
    jpeg: &[u8],
    quality: f32,
    speed: u8,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Vec<(K, Vec<u8>)>, PreviewError> {
    let probe = jpeg::probe::read(&mut BufReader::new(Cursor::new(jpeg)))?;
    if probe.hdr == Hdr::GainMap {
        return render_gain_mapped_jpeg_at(jpeg, quality, speed, keys, fit);
    }
    let (image, icc) = decode(ImageReader::with_format(
        Cursor::new(jpeg),
        ImageFormat::Jpeg,
    ))?;
    encode_stills(
        pyramid(sdr_pixels(image)?, keys, fit)?,
        &Coding::Sdr(ColorSpace::from_icc(icc)),
        quality,
        speed,
    )
}

/// Run `scale`, then convert the result to BT.2100 PQ.
///
/// HLG/PQ HEIF is decoded in the file's own transfer. We convert after the
/// first downsample so it touches far fewer pixels. This is not a tone-map
/// to SDR: HDR stays HDR.
fn pq_after_scale(
    image: Image<'static>,
    primaries: u16,
    transfer: u16,
    scale: impl FnOnce(Image<'static>) -> Result<Image<'static>, PreviewError>,
) -> Result<Image<'static>, PreviewError> {
    let mut image = scale(image)?;
    if !pq::to_bt2100_pq(&mut image, primaries, transfer) {
        return Err(PreviewError::HdrUnsupported);
    }
    Ok(image)
}

/// Resize to the first (largest) key only.
///
/// Used before PQ conversion so we do not convert the full-resolution
/// image. [`pyramid`] then continues from this already-small result; the
/// first key's resize is a no-op if it is already that size.
fn first_fit<K: Copy>(
    image: Image<'static>,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Image<'static>, PreviewError> {
    let Some(&key) = keys.first() else {
        return Ok(image);
    };
    let (width, height) = fit(image.width(), image.height(), key);
    resize(&mut Resizer::new(), image, width, height)
}

/// Resize one image once per key, largest first.
///
/// Pixel size comes from `fit(current_w, current_h, key)`, not from `K`.
/// Each step feeds the next, so a 512 → 256 → 128 preview does not go back
/// to the original for the smaller sizes.
fn pyramid<K: Copy>(
    mut image: Image<'static>,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Vec<(K, Image<'static>)>, PreviewError> {
    let mut resizer = Resizer::new();
    let mut sizes = Vec::with_capacity(keys.len());
    for &key in keys {
        let (width, height) = fit(image.width(), image.height(), key);
        image = resize(&mut resizer, image, width, height)?;
        sizes.push((key, image.copy()));
    }
    Ok(sizes)
}

/// Like [`pyramid`], but for a photo and its gain map together.
///
/// The box always comes from the **base**. The map is often a smaller
/// plane, so it is scaled by the same ratio (`map * base_out / base_in`)
/// instead of being fitted as if it were the photo. Fitting the map on its
/// own would misalign the two planes in the HDR AVIF.
fn pyramid_pair<K: Copy>(
    mut base: Image<'static>,
    mut map: Image<'static>,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Vec<(K, Image<'static>, Image<'static>)>, PreviewError> {
    let (base_width, base_height) = (base.width(), base.height());
    let (map_width, map_height) = (map.width(), map.height());
    let mut resizer = Resizer::new();
    let mut sizes = Vec::with_capacity(keys.len());
    for &key in keys {
        let (width, height) = fit(base_width, base_height, key);
        base = resize(&mut resizer, base, width, height)?;
        map = resize(
            &mut resizer,
            map,
            proportional(width, map_width, base_width),
            proportional(height, map_height, base_height),
        )?;
        sizes.push((key, base.copy(), map.copy()));
    }
    Ok(sizes)
}

/// One HDR AVIF per base + gain-map pair.
///
/// Base and map each encode to AV1 (in parallel). They are not two AVIFs:
/// `avif::write` muxes both bitstreams plus the gain-map metadata into one
/// file.
fn encode_pairs<K: Copy>(
    scaled: Vec<(K, Image<'static>, Image<'static>)>,
    metadata: &GainMapMetadata,
    color: &ColorSpace,
    quality: f32,
    speed: u8,
) -> Result<Vec<(K, Vec<u8>)>, PreviewError> {
    let encoded = thread::scope(|scope| {
        let encodes: Vec<_> = scaled
            .iter()
            .map(|(key, base, gain_map)| {
                let base = scope.spawn(|| av1::encode(base, quality, speed));
                let gain_map = scope.spawn(|| av1::encode(gain_map, quality, speed));
                (*key, base, gain_map)
            })
            .collect();
        encodes
            .into_iter()
            .map(|(key, base, gain_map)| Ok((key, join(base)?, join(gain_map)?)))
            .collect::<Result<Vec<_>, PreviewError>>()
    })?;
    Ok(encoded
        .iter()
        .map(|(key, base, gain_map)| (*key, avif::write(base, gain_map, metadata, color)))
        .collect())
}

/// JPEG whose HDR lives in an MPF gain-map image.
///
/// `jpeg::decode::size` is the stored JPEG pixel size, not `K`. The first
/// key's `fit(...)` is the largest output we need; turbojpeg then decodes a
/// reduced DCT size near that, so we do not fully decode a huge base only
/// to shrink it. The map is decoded at the same ratio. [`pyramid_pair`]
/// then hits the exact sizes.
fn render_gain_mapped_jpeg_at<K: Copy>(
    file: &[u8],
    quality: f32,
    speed: u8,
    keys: &[K],
    fit: impl Fn(u32, u32, K) -> (u32, u32),
) -> Result<Vec<(K, Vec<u8>)>, PreviewError> {
    let gain_map = find_gain_map(file).ok_or(PreviewError::HdrUnsupported)?;
    let (full_width, full_height) = jpeg::decode::size(file)?;
    let (need_width, need_height) = match keys.first() {
        Some(&key) => fit(full_width, full_height, key),
        None => (full_width, full_height),
    };
    let (base, map) = thread::scope(|scope| {
        let map = scope.spawn(|| {
            decode_jpeg(gain_map.jpeg, |width, height| {
                (
                    proportional(need_width, width, full_width),
                    proportional(need_height, height, full_height),
                )
            })
        });
        let base = decode_jpeg(file, |_, _| (need_width, need_height));
        (base, join(map))
    });
    let Jpeg {
        image: base,
        orientation,
        icc,
    } = base?;
    let mut map = map?.image;
    map.apply_orientation(orientation);

    let map = if map.color().channel_count() == 1 {
        let size = image_size(&map);
        pixels(map.into_luma8().into_raw(), size, PixelType::U8)
    } else {
        rgb(map)
    }?;
    encode_pairs(
        pyramid_pair(rgb(base)?, map, keys, fit)?,
        &gain_map.metadata,
        &ColorSpace::from_icc(icc),
        quality,
        speed,
    )
}

/// The thread's result, re-raising its panic if it had one.
fn join<T>(handle: ScopedJoinHandle<'_, T>) -> T {
    handle
        .join()
        .unwrap_or_else(|panic| panic::resume_unwind(panic))
}

/// The decoded image, already upright, and its ICC profile if it has one.
fn decode<R: BufRead + Seek>(
    reader: ImageReader<R>,
) -> Result<(DynamicImage, Option<Vec<u8>>), PreviewError> {
    let decode_error = |error: ImageError| match error {
        ImageError::IoError(error) => PreviewError::Io(error),
        other => PreviewError::Decode(other.to_string()),
    };
    let mut decoder = reader.into_decoder().map_err(decode_error)?;
    let orientation = decoder.orientation().map_err(decode_error)?;
    let icc = decoder.icc_profile().map_err(decode_error)?;
    let mut image = DynamicImage::from_decoder(decoder).map_err(decode_error)?;
    image.apply_orientation(orientation);
    Ok((image, icc))
}
