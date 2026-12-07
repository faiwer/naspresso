//! Resize once per key, largest first, each step feeding the next.

use fast_image_resize::{Resizer, images::Image};

use super::super::{
    PreviewError,
    resize::{proportional, resize},
};

/// Resize to the first (largest) key only.
///
/// Used before PQ conversion so we do not convert the full-resolution
/// image. [`pyramid`] then continues from this already-small result; the
/// first key's resize is a no-op if it is already that size.
pub(super) fn first_fit<K: Copy>(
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
pub(super) fn pyramid<K: Copy>(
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
pub(super) fn pyramid_pair<K: Copy>(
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
