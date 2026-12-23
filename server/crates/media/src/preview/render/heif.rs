//! HEIF and AVIF sources, decoded and re-encoded as preview AVIFs.

use fast_image_resize::images::Image;

use super::{
    super::PreviewError,
    encode::{Coding, encode_pairs, encode_stills},
    pyramid::{first_fit, pyramid, pyramid_pair},
};
use crate::{
    gain_map::GainMapMetadata,
    heif::{
        avif::ColorSpace,
        decode::{decode as decode_heif, decode_gain_mapped as decode_gain_mapped_heif},
    },
    metadata::Hdr,
    pq,
};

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
        Some(Hdr::None | Hdr::GainMap | Hdr::Unknown | Hdr::Fake) | None => {
            let decoded = decode_heif(file, false)?;
            Ok(HeifPixels::Sdr {
                image: decoded.image,
                color: decoded.color,
            })
        }
    }
}

/// HEIF/AVIF → one AVIF per key.
///
/// SDR and PQ/HLG go through [`pyramid`] then [`encode_stills`]. A gain map
/// goes through [`pyramid_pair`] then [`encode_pairs`] so the two planes
/// stay aligned. PQ conversion waits until after the first downsample.
pub(super) fn render_heif_at<K: Copy>(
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
