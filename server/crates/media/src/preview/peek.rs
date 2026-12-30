//! One image fitted in a box: the original bytes, or a single AVIF.

use std::{
    fs,
    io::{BufReader, Cursor, Read, Seek},
    path::Path,
};

use super::{PreviewError, render::render_fitted, resize::fit_box};
use crate::{
    ImageMetadata, Probe,
    probe::{self, probe_file, probe_reader},
};

/// A requested side above this is streamed unchanged. Encoding it is the
/// expensive case the cap exists to avoid.
const MAX_SIDE: u32 = 4096;

/// Whether to stream the file or resize it into the box.
pub enum Peek {
    /// The source bytes, with this content type.
    Original { mime: &'static str },
    /// The image is larger than the box by enough to be worth an AVIF.
    Resize,
}

/// `width` and `height` must both be at least 1.
pub fn require_box(width: u32, height: u32) -> Result<(), PreviewError> {
    if width == 0 || height == 0 {
        return Err(PreviewError::ZeroSide);
    }
    Ok(())
}

/// Whether `path` should be streamed as stored or resized into `width`×`height`.
pub fn classify_peek_file(path: &Path, width: u32, height: u32) -> Result<Peek, PreviewError> {
    require_box(width, height)?;
    let Some(probe) = probe_file(path)? else {
        return Err(PreviewError::UnsupportedFormat("application/octet-stream"));
    };
    decide(&probe, width, height)
}

/// [`classify_file`] for an image already open at the start of `reader`.
/// `name` supplies the extension and is not opened.
pub fn classify_peek_reader<R: Read + Seek>(
    name: &Path,
    reader: R,
    width: u32,
    height: u32,
) -> Result<Peek, PreviewError> {
    require_box(width, height)?;
    let mut reader = BufReader::with_capacity(probe::SNIFF_LEN, reader);
    let Some(probe) = probe_reader(name, &mut reader)? else {
        return Err(PreviewError::UnsupportedFormat("application/octet-stream"));
    };
    decide(&probe, width, height)
}

/// An AVIF of the image at `path` fitted inside `width`×`height`. Never
/// upscales. A gain map or PQ image stays HDR; HLG is carried as PQ.
pub fn render_box_file(
    path: &Path,
    width: u32,
    height: u32,
    quality: f32,
    speed: u8,
) -> Result<Vec<u8>, PreviewError> {
    render_bytes(path, &fs::read(path)?, width, height, quality, speed)
}

/// [`render_box_file`] for an image already open at the start of `reader`.
pub fn render_box_reader<R: Read + Seek>(
    name: &Path,
    mut reader: R,
    width: u32,
    height: u32,
    quality: f32,
    speed: u8,
) -> Result<Vec<u8>, PreviewError> {
    let mut bytes = Vec::new();
    reader.read_to_end(&mut bytes)?;
    render_bytes(name, &bytes, width, height, quality, speed)
}

fn decide(probe: &Probe, width: u32, height: u32) -> Result<Peek, PreviewError> {
    let image = still(probe)?;
    // At least 85% of the original on both sides: a resize would change
    // almost nothing, and a larger request would only upscale.
    let close = close_enough(image.width, width) && close_enough(image.height, height);
    if width > MAX_SIDE || height > MAX_SIDE || close {
        Ok(Peek::Original { mime: probe.mime })
    } else {
        Ok(Peek::Resize)
    }
}

fn close_enough(original: u32, requested: u32) -> bool {
    u64::from(original) * 85 <= u64::from(requested) * 100
}

/// A still image the probe understood. An animation is refused so a peek
/// never flattens it into a frame.
fn still(probe: &Probe) -> Result<ImageMetadata, PreviewError> {
    let Some(image) = probe.image else {
        return Err(PreviewError::Decode("image size is missing".to_owned()));
    };
    if image.animated {
        return Err(PreviewError::Animated);
    }
    Ok(image)
}

fn render_bytes(
    name: &Path,
    bytes: &[u8],
    width: u32,
    height: u32,
    quality: f32,
    speed: u8,
) -> Result<Vec<u8>, PreviewError> {
    require_box(width, height)?;
    let probe = probe_bytes(name, bytes)?;
    still(&probe)?;
    render_fitted(&probe, bytes, quality, speed, |w, h| {
        fit_box(w, h, width, height)
    })
}

fn probe_bytes(name: &Path, bytes: &[u8]) -> Result<Probe, PreviewError> {
    let mut reader = BufReader::with_capacity(probe::SNIFF_LEN, Cursor::new(bytes));
    probe_reader(name, &mut reader)?
        .ok_or(PreviewError::UnsupportedFormat("application/octet-stream"))
}

#[cfg(test)]
mod tests {
    use crate::{Geo, Hdr};

    use super::*;

    #[test]
    fn a_zero_side_is_rejected() {
        assert!(matches!(require_box(0, 8), Err(PreviewError::ZeroSide)));
        assert!(require_box(1, 1).is_ok());
    }

    #[test]
    fn a_request_close_to_the_image_streams_it() {
        let probe = jpeg(1000, 500);
        assert!(matches!(
            decide(&probe, 850, 425).unwrap(),
            Peek::Original { mime: "image/jpeg" }
        ));
        assert!(matches!(
            decide(&probe, 2000, 2000).unwrap(),
            Peek::Original { .. }
        ));
        assert!(matches!(decide(&probe, 849, 425).unwrap(), Peek::Resize));
        assert!(matches!(decide(&probe, 850, 424).unwrap(), Peek::Resize));
        assert!(matches!(decide(&probe, 2000, 100).unwrap(), Peek::Resize));
    }

    #[test]
    fn a_request_above_4096_streams_the_original() {
        let probe = jpeg(20_000, 10_000);
        assert!(matches!(
            decide(&probe, 5_000, 5_000).unwrap(),
            Peek::Original { .. }
        ));
        assert!(matches!(
            decide(&probe, 4_096, 4_096).unwrap(),
            Peek::Resize
        ));
    }

    #[test]
    fn a_probed_still_is_resized_and_an_animation_is_refused() {
        assert!(matches!(
            decide(&probe("image/heic", 40, 40, false), 20, 20).unwrap(),
            Peek::Resize
        ));
        assert!(matches!(
            decide(&probe("image/jxl", 40, 40, false), 20, 20).unwrap(),
            Peek::Resize
        ));
        assert!(matches!(
            decide(&probe("image/gif", 40, 40, true), 80, 80),
            Err(PreviewError::Animated)
        ));
        assert!(matches!(
            decide(
                &Probe {
                    mime: "image/jpeg",
                    image: None,
                },
                10,
                10,
            ),
            Err(PreviewError::Decode(_))
        ));
        assert!(matches!(
            decide(&probe("image/bmp", 10, 10, false), 40, 40).unwrap(),
            Peek::Original { mime: "image/bmp" }
        ));
    }

    #[test]
    fn a_png_near_the_box_is_the_original_and_a_smaller_box_is_an_avif() {
        let png = png(32, 16);
        let name = Path::new("dot.png");
        let class = classify_peek_reader(name, Cursor::new(png.clone()), 40, 40).unwrap();
        assert!(matches!(class, Peek::Original { mime: "image/png" }));

        let avif = render_box_reader(name, Cursor::new(png), 10, 10, 40.0, 10).unwrap();
        let mut reader = BufReader::new(Cursor::new(avif));
        let fitted = probe_reader(Path::new("fitted.avif"), &mut reader)
            .unwrap()
            .unwrap();
        let image = fitted.image.unwrap();
        assert_eq!((image.width, image.height), (10, 5));
        assert!(!image.animated);
    }

    fn jpeg(width: u32, height: u32) -> Probe {
        probe("image/jpeg", width, height, false)
    }

    fn probe(mime: &'static str, width: u32, height: u32, animated: bool) -> Probe {
        Probe {
            mime,
            image: Some(ImageMetadata {
                width,
                height,
                hdr: Hdr::None,
                animated,
                geo: Geo::None,
                taken_at: None,
            }),
        }
    }

    fn png(width: u32, height: u32) -> Vec<u8> {
        let image = image::RgbImage::from_pixel(width, height, image::Rgb([200, 10, 10]));
        let mut bytes = Vec::new();
        image::DynamicImage::ImageRgb8(image)
            .write_to(&mut Cursor::new(&mut bytes), image::ImageFormat::Png)
            .unwrap();
        bytes
    }
}
