//! JPEG sources, including an MPF gain map.

use std::{
    io::{BufReader, Cursor},
    thread,
};

use fast_image_resize::PixelType;
use image::{ImageFormat, ImageReader};

use super::{
    super::{
        PreviewError,
        resize::{image_size, pixels, proportional, rgb},
    },
    decode::{decode, sdr_pixels},
    encode::{Coding, encode_pairs, encode_stills, join},
    pyramid::{pyramid, pyramid_pair},
};
use crate::{
    heif::avif::ColorSpace,
    jpeg::{
        self,
        decode::{Jpeg, decode as decode_jpeg},
        mpf::find_gain_map,
    },
    metadata::Hdr,
};

/// JPEG bytes, usually from a JXL that was just a packed JPEG.
///
/// Re-probes because that JPEG may itself have an MPF gain map. A normal
/// `image/jpeg` file with a gain map is handled in `render_at` directly.
pub(super) fn render_jpeg_at<K: Copy>(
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

/// JPEG whose HDR lives in an MPF gain-map image.
///
/// `jpeg::decode::size` is the stored JPEG pixel size, not `K`. The first
/// key's `fit(...)` is the largest output we need; turbojpeg then decodes a
/// reduced DCT size near that, so we do not fully decode a huge base only
/// to shrink it. The map is decoded at the same ratio. [`pyramid_pair`]
/// then hits the exact sizes.
pub(super) fn render_gain_mapped_jpeg_at<K: Copy>(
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
