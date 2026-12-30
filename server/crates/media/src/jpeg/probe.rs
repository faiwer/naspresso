//! JPEG: size from the frame header; orientation, position, date and
//! gain-map HDR from the segments before it. Segment bodies are skipped, except EXIF's
//! directories and XMP, which is read until a match.

use std::io::{self, BufReader, Read, Seek};

use super::markers::{
    APP1, APP2, EOI, EXIF_ID, ISO_GAIN_MAP_ID, MPF_ID, SOI, SOS, XMP_ID, is_standalone,
};
use crate::{
    bytes::{contains_any, invalid_data, read_array, read_u8, read_u16, skip},
    exif::{Exif, read_exif, upright},
    metadata::{Hdr, ImageMetadata},
};

/// XMP properties of Ultra HDR and of Apple's HDR JPEGs.
const GAIN_MAP_XMP: [&[u8]; 2] = [b"hdrgm:Version", b"HDRGainMapVersion"];

/// Expects the reader at the start of the file.
pub fn read<R: Read + Seek>(reader: &mut BufReader<R>) -> io::Result<ImageMetadata> {
    if read_array(reader)? != [0xFF, SOI] {
        return Err(invalid_data("not a JPEG"));
    }

    let mut gain_map = false;
    let mut present = false;
    let mut exif = Exif::NONE;
    loop {
        let marker = next_marker(reader)?;
        if is_standalone(marker) {
            continue;
        }
        if marker == SOS || marker == EOI {
            return Err(invalid_data("no frame header before the image data"));
        }
        let body = u64::from(read_u16(reader)?)
            .checked_sub(2)
            .ok_or_else(|| invalid_data("segment shorter than its length field"))?;

        match marker {
            _ if is_frame_header(marker) => {
                let [_precision, h1, h0, w1, w0] = read_array(reader)?;
                let height = u16::from_be_bytes([h1, h0]);
                let width = u16::from_be_bytes([w1, w0]);
                // A zero height is defined later by a DNL segment; too rare to chase.
                if width == 0 || height == 0 {
                    return Err(invalid_data("no size in the frame header"));
                }
                let (width, height) = upright((width.into(), height.into()), exif.orientation);
                return Ok(ImageMetadata {
                    width,
                    height,
                    hdr: hdr(gain_map, present),
                    animated: false,
                    geo: exif.geo,
                    taken_at: exif.taken_at,
                });
            }
            APP1 => match read_id(reader, body, &[XMP_ID, EXIF_ID])? {
                (Some(XMP_ID), rest) => gain_map |= contains_any(reader, rest, &GAIN_MAP_XMP)?,
                (Some(_), rest) => exif = read_exif(reader, rest)?,
                (None, rest) => skip(reader, rest)?,
            },
            APP2 => {
                let (id, rest) = read_id(reader, body, &[ISO_GAIN_MAP_ID, MPF_ID])?;
                present |= id.is_some();
                skip(reader, rest)?;
            }
            _ => skip(reader, body)?,
        }
    }
}

fn next_marker(reader: &mut impl Read) -> io::Result<u8> {
    if read_u8(reader)? != 0xFF {
        return Err(invalid_data("expected a marker"));
    }
    // Any number of 0xFF fill bytes may precede the marker code.
    loop {
        let code = read_u8(reader)?;
        if code != 0xFF {
            return Ok(code);
        }
    }
}

/// `gain_map` is the XMP declaration; `present` is an MPF index or an ISO
/// 21496-1 block. A declaration without either points at nothing.
fn hdr(gain_map: bool, present: bool) -> Hdr {
    match (gain_map, present) {
        (true, true) => Hdr::GainMap,
        (true, false) => Hdr::Fake,
        (false, _) => Hdr::None,
    }
}

/// SOF0 to SOF15, minus the Huffman (C4), arithmetic (CC) and reserved (C8)
/// markers that share the range.
fn is_frame_header(marker: u8) -> bool {
    matches!(marker, 0xC0..=0xCF) && !matches!(marker, 0xC4 | 0xC8 | 0xCC)
}

/// Which of `ids` a segment body of `body` bytes opens with, if any, and how
/// many of its bytes are left unread. Reads only as far as some id still
/// matches, so whatever follows a match is untouched.
fn read_id<'a>(
    reader: &mut impl Read,
    body: u64,
    ids: &[&'a [u8]],
) -> io::Result<(Option<&'a [u8]>, u64)> {
    let mut prefix = Vec::new();
    loop {
        let left = body - prefix.len() as u64;
        if let Some(id) = ids.iter().find(|id| **id == prefix) {
            return Ok((Some(id), left));
        }
        let matching = ids
            .iter()
            .any(|id| id.starts_with(&prefix) && id.len() as u64 <= body);
        if !matching {
            return Ok((None, left));
        }
        prefix.push(read_u8(reader)?);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{PARIS, page_reader, paris, paris_taken_at, tiff};

    fn segment(marker: u8, body: &[u8]) -> Vec<u8> {
        let len = u16::try_from(body.len() + 2).unwrap();
        [&[0xFF, marker][..], &len.to_be_bytes(), body].concat()
    }

    fn frame_header(width: u16, height: u16) -> Vec<u8> {
        let mut body = vec![8];
        body.extend_from_slice(&height.to_be_bytes());
        body.extend_from_slice(&width.to_be_bytes());
        body.extend_from_slice(&[1, 1, 0x11, 0]);
        segment(0xC0, &body)
    }

    fn jpeg(segments: &[Vec<u8>]) -> Vec<u8> {
        let mut data = vec![0xFF, SOI];
        for segment in segments {
            data.extend_from_slice(segment);
        }
        data.extend_from_slice(&[0xFF, SOS, 0, 2]);
        data.extend_from_slice(&[0xAB; 1000]);
        data
    }

    /// A phone-sized EXIF block, mostly a thumbnail.
    fn exif() -> Vec<u8> {
        let mut body = b"Exif\0\0".to_vec();
        body.resize(60_000, 0x55);
        segment(APP1, &body)
    }

    fn xmp(properties: &str) -> Vec<u8> {
        let body = [XMP_ID, b"<x:xmpmeta ", properties.as_bytes(), b"/>"].concat();
        segment(APP1, &body)
    }

    #[test]
    fn reads_the_size_of_a_plain_jpeg() {
        let (mut reader, _) = page_reader(jpeg(&[frame_header(640, 480)]));
        let meta = read(&mut reader).unwrap();
        assert_eq!((meta.width, meta.height, meta.hdr), (640, 480, Hdr::None));
    }

    #[test]
    fn skips_exif_instead_of_reading_it() {
        let data = jpeg(&[exif(), frame_header(4032, 3024)]);
        let (mut reader, read_bytes) = page_reader(data);

        let meta = read(&mut reader).unwrap();
        assert_eq!((meta.width, meta.height), (4032, 3024));
        // The first page, then the page at the frame header.
        assert!(
            read_bytes.get() <= 2 * 4096,
            "read {} bytes",
            read_bytes.get()
        );
    }

    #[test]
    fn turns_the_size_by_the_exif_orientation() {
        let mut body = [EXIF_ID, &tiff(6)].concat();
        body.resize(60_000, 0x55);
        let data = jpeg(&[segment(APP1, &body), frame_header(4032, 3024)]);
        let (mut reader, read_bytes) = page_reader(data);

        let meta = read(&mut reader).unwrap();
        assert_eq!((meta.width, meta.height), (3024, 4032));
        assert!(
            read_bytes.get() <= 2 * 4096,
            "read {} bytes",
            read_bytes.get()
        );
    }

    #[test]
    fn reads_the_exif_position_and_date() {
        let mut body = [EXIF_ID, &PARIS.build()].concat();
        body.resize(60_000, 0x55);
        let data = jpeg(&[segment(APP1, &body), frame_header(4032, 3024)]);
        let (mut reader, read_bytes) = page_reader(data);

        let meta = read(&mut reader).unwrap();
        assert_eq!((meta.width, meta.height, meta.geo), (3024, 4032, paris()));
        assert_eq!(meta.taken_at, paris_taken_at());
        assert!(
            read_bytes.get() <= 2 * 4096,
            "read {} bytes",
            read_bytes.get()
        );
    }

    #[test]
    fn finds_an_ultra_hdr_gain_map_in_xmp() {
        let data = jpeg(&[
            exif(),
            xmp(r#"hdrgm:Version="1.0""#),
            segment(APP2, MPF_ID),
            frame_header(4000, 3000),
        ]);
        let (mut reader, _) = page_reader(data);
        assert_eq!(read(&mut reader).unwrap().hdr, Hdr::GainMap);
    }

    #[test]
    fn finds_an_apple_gain_map_in_xmp() {
        let data = jpeg(&[
            xmp(r#"HDRGainMap:HDRGainMapVersion="65536""#),
            segment(APP2, MPF_ID),
            frame_header(8, 8),
        ]);
        let (mut reader, _) = page_reader(data);
        assert_eq!(read(&mut reader).unwrap().hdr, Hdr::GainMap);
    }

    #[test]
    fn a_declared_gain_map_without_one_is_fake() {
        let data = jpeg(&[xmp(r#"hdrgm:Version="1.0""#), frame_header(8, 8)]);
        let (mut reader, _) = page_reader(data);
        assert_eq!(read(&mut reader).unwrap().hdr, Hdr::Fake);
    }

    #[test]
    fn finds_an_iso_gain_map_segment() {
        let iso = segment(APP2, &[ISO_GAIN_MAP_ID, &[0, 0, 0, 0]].concat());
        let data = jpeg(&[xmp(r#"hdrgm:Version="1.0""#), iso, frame_header(8, 8)]);
        let (mut reader, _) = page_reader(data);
        assert_eq!(read(&mut reader).unwrap().hdr, Hdr::GainMap);
    }

    #[test]
    fn ignores_xmp_without_gain_map_properties() {
        let data = jpeg(&[xmp(r#"xmp:Rating="5""#), frame_header(8, 8)]);
        let (mut reader, _) = page_reader(data);
        assert_eq!(read(&mut reader).unwrap().hdr, Hdr::None);
    }

    #[test]
    fn rejects_non_jpegs_and_truncated_files() {
        let (mut reader, _) = page_reader(b"GIF89a".to_vec());
        assert!(read(&mut reader).is_err());

        let mut truncated = jpeg(&[exif(), frame_header(8, 8)]);
        truncated.truncate(10_000);
        let (mut reader, _) = page_reader(truncated);
        assert!(read(&mut reader).is_err());
    }
}
