use num_enum::{IntoPrimitive, TryFromPrimitive};
use serde::Serialize;

use crate::{geo::Geo, taken_at::TakenAt};

/// What a listing knows about an image from its headers, without decoding it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ImageMetadata {
    /// Pixels, upright: as shown once the orientation is applied.
    pub width: u32,
    pub height: u32,
    pub hdr: Hdr,
    /// Whether it has frames to play: a GIF, APNG, WebP or JPEG XL animation,
    /// or a HEIF or AVIF sequence. Previews show the first frame.
    pub animated: bool,
    /// Where it was taken, from EXIF.
    pub geo: Geo,
    /// When it was taken, from EXIF.
    pub taken_at: Option<TakenAt>,
}

/// How an image carries high dynamic range, if at all.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, IntoPrimitive, TryFromPrimitive)]
#[repr(u8)]
#[serde(rename_all = "snake_case")]
pub enum Hdr {
    None = 0,
    /// Headers did not settle HDR. Packed JXL (a gain map would be inside the
    /// JPEG); Apple HEIC aux (headroom is in MakerNote). Resize opens the rest.
    Unknown = 1,
    /// An SDR image plus a gain map: Ultra HDR, ISO 21496-1, or Apple's when
    /// the `tmap` item is in the headers.
    GainMap = 2,
    /// The PQ transfer function (SMPTE ST 2084).
    Pq = 3,
    /// The hybrid log-gamma transfer function.
    Hlg = 4,
    /// Metadata declares HDR, but the file holds none. A JPEG whose XMP names
    /// a gain map while no MPF index or ISO 21496-1 block carries one.
    Fake = 5,
}
