//! AV1-encode color and alpha, then mux one AVIF per size.

use std::{
    panic,
    thread::{self, ScopedJoinHandle},
};

use fast_image_resize::{PixelType, images::Image};

use super::super::{PreviewError, resize::pixels};
use crate::{
    av1,
    gain_map::GainMapMetadata,
    heif::avif::{self, ColorSpace},
};

/// Pixel coding of a still that has no gain map. Picks `av1::encode` vs
/// `encode_pq`, and `avif::write_sdr` vs `write_pq`.
pub(super) enum Coding {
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
pub(super) fn encode_stills<K: Copy>(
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

/// One HDR AVIF per base + gain-map pair.
///
/// Base and map each encode to AV1 (in parallel). They are not two AVIFs:
/// `avif::write` muxes both bitstreams plus the gain-map metadata into one
/// file.
pub(super) fn encode_pairs<K: Copy>(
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

/// The thread's result, re-raising its panic if it had one.
pub(super) fn join<T>(handle: ScopedJoinHandle<'_, T>) -> T {
    handle
        .join()
        .unwrap_or_else(|panic| panic::resume_unwind(panic))
}
