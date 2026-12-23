//! Read an image and encode an AVIF at each requested size.

use std::{
    fs,
    io::{BufReader, Cursor, Read, Seek},
    path::Path,
};

use image::ImageReader;

use super::{
    super::{PreviewError, PreviewSize, resize::fit},
    decode::{decode, sdr_pixels},
    encode::{Coding, encode_stills},
    heif::render_heif_at,
    jpeg::render_gain_mapped_jpeg_at,
    jxl::render_jxl_at,
    pyramid::pyramid,
};
use crate::{
    heif::avif::ColorSpace,
    metadata::Hdr,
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

/// A large preview or the thumbnail pyramid from the image at `path`, at AVIF `quality`
/// `1..=100` and `speed` `1..=10`, slowest to fastest. Blocks: decoding and
/// encoding are CPU-bound.
pub fn render(
    path: &Path,
    size: PreviewSize,
    quality: f32,
    speed: u8,
) -> Result<Rendered, PreviewError> {
    let Some(probe) = probe_file(path)? else {
        return Err(PreviewError::UnsupportedFormat("application/octet-stream"));
    };
    render_probed(&probe, &fs::read(path)?, size, quality, speed)
}

/// [`render`] for an image already open at the start of `reader`. `name`
/// supplies the extension and is not opened.
pub fn render_reader<R: Read + Seek>(
    name: &Path,
    mut reader: R,
    size: PreviewSize,
    quality: f32,
    speed: u8,
) -> Result<Rendered, PreviewError> {
    let mut bytes = Vec::new();
    reader.read_to_end(&mut bytes)?;
    let mut buffered = BufReader::with_capacity(probe::SNIFF_LEN, Cursor::new(&bytes));
    let Some(probe) = probe_reader(name, &mut buffered)? else {
        return Err(PreviewError::UnsupportedFormat("application/octet-stream"));
    };
    render_probed(&probe, &bytes, size, quality, speed)
}

fn render_probed(
    probe: &Probe,
    bytes: &[u8],
    size: PreviewSize,
    quality: f32,
    speed: u8,
) -> Result<Rendered, PreviewError> {
    let sizes = if size.is_thumbnail() {
        &PreviewSize::THUMBNAILS[..]
    } else {
        std::slice::from_ref(&size)
    };
    Ok(Rendered::new(render_at(
        probe,
        bytes,
        quality,
        speed,
        sizes,
        |width, height, size| fit(width, height, size.px()),
    )?))
}

/// One AVIF for peek: same decode / HDR / encode as preview, but one size.
///
/// The key is a dummy `()`. Peek's only size policy is `fit` (a box, not a
/// longest-side thumbnail).
pub fn render_fitted(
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

/// The AVIF from a one-key [`render_at`]. Peek always passes `&[()]`, so
/// there is exactly one. Preview never calls this.
fn one_avif<K>(mut avifs: Vec<(K, Vec<u8>)>) -> Result<Vec<u8>, PreviewError> {
    Ok(avifs.pop().expect("at least one size").1)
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
                Some(Hdr::None | Hdr::Fake) | None => {}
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
