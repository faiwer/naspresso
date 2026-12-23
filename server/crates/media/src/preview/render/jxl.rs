//! JPEG XL sources. A packed JPEG is handed to the JPEG path.

use fast_image_resize::images::Image;

use super::{
    super::PreviewError,
    encode::{Coding, encode_pairs, encode_stills},
    jpeg::render_jpeg_at,
    pyramid::{pyramid, pyramid_pair},
};
use crate::{
    gain_map::GainMapMetadata,
    heif::avif::ColorSpace,
    jxl::{
        decode::{decode_pq as decode_jxl_pq, decode_sdr as decode_jxl_sdr, unpack_jpeg},
        gain_map::decode_gain_mapped,
    },
    metadata::Hdr,
};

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
        Some(Hdr::None | Hdr::Fake) | None => {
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

/// JXL → one AVIF per key. A packed JPEG is handed to [`render_jpeg_at`]
/// because the JPEG, not the JXL wrapper, knows about gain maps.
pub(super) fn render_jxl_at<K: Copy>(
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
