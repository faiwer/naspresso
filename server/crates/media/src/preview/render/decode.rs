//! Bytes the `image` crate can decode, as upright pixels.

use std::io::{BufRead, Seek};

use fast_image_resize::{PixelType, images::Image};
use image::{DynamicImage, ImageDecoder, ImageError, ImageReader};

use super::super::{
    PreviewError,
    resize::{image_size, pixels, rgb},
};

/// The decoded image, already upright, and its ICC profile if it has one.
pub(super) fn decode<R: BufRead + Seek>(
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

/// `image` crate pixels as a fast_image_resize buffer: RGB, or RGBA when
/// there is a real alpha channel (then `split_alpha` will peel it off).
pub(super) fn sdr_pixels(image: DynamicImage) -> Result<Image<'static>, PreviewError> {
    if image.color().has_alpha() {
        let size = image_size(&image);
        pixels(image.into_rgba8().into_raw(), size, PixelType::U8x4)
    } else {
        rgb(image)
    }
}
