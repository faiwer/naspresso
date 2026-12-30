//! Orientation, GPS position and capture date as EXIF and TIFF store them. EXIF
//! is a TIFF structure: its first directory has the orientation, and points to
//! the directories with the position and the date. Orientation 1 is upright, 5
//! to 8 turn the image a quarter.
//!
//! A directory (IFD) is a 2-byte entry count, then 12-byte entries of a tag, a
//! type, a value count and the value or its offset.

use std::io::{self, BufReader, Read, Seek};

use crate::{
    bytes::skip,
    geo::{Geo, GeoPoint},
    taken_at::TakenAt,
};

const ORIENTATION_TAG: u16 = 0x0112;
const EXIF_IFD_TAG: u16 = 0x8769;
const GPS_IFD_TAG: u16 = 0x8825;
/// `DateTimeOriginal`. `DateTime`, in the first directory, is the last edit.
const TAKEN_AT_TAG: u16 = 0x9003;
const LATITUDE_REF_TAG: u16 = 1;
const LATITUDE_TAG: u16 = 2;
const LONGITUDE_REF_TAG: u16 = 3;
const LONGITUDE_TAG: u16 = 4;
/// The type of a NUL-terminated string.
const ASCII: u16 = 2;
/// The type of a fraction: a 4-byte numerator, then a 4-byte denominator.
const RATIONAL: u16 = 5;
const HEADER_LEN: u64 = 8;
const ENTRY_LEN: u64 = 12;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Exif {
    pub orientation: u32,
    pub geo: Geo,
    pub taken_at: Option<TakenAt>,
}

impl Exif {
    /// What an image without EXIF has.
    pub const NONE: Self = Self {
        orientation: 1,
        geo: Geo::None,
        taken_at: None,
    };
}

/// The size of a `width`×`height` image once turned upright by `orientation`.
pub fn upright((width, height): (u32, u32), orientation: u32) -> (u32, u32) {
    if matches!(orientation, 5..=8) {
        (height, width)
    } else {
        (width, height)
    }
}

/// Reads the TIFF structure filling the next `len` bytes, and leaves the
/// reader past them. What's missing or malformed is as in [`Exif::NONE`]. Only
/// the directories, the position and the date are read, not the whole structure.
pub fn read_exif<R: Read + Seek>(reader: &mut BufReader<R>, len: u64) -> io::Result<Exif> {
    let mut block = Block::new(reader, len);
    let exif = block.read_tiff()?;
    block.finish()?;
    Ok(exif)
}

/// [`read_exif`] for the payload of a HEIF item or a JPEG XL box, which starts
/// with the offset to the TIFF structure past it.
pub fn read_prefixed_exif<R: Read + Seek>(reader: &mut BufReader<R>, len: u64) -> io::Result<Exif> {
    let mut block = Block::new(reader, len);
    let mut exif = Exif::NONE;
    if let Some(offset) = block.read_at(0)? {
        block.tiff_at = 4 + u64::from(u32::from_be_bytes(offset));
        exif = block.read_tiff()?;
    }
    block.finish()?;
    Ok(exif)
}

/// The bytes holding a TIFF structure, read in pieces.
struct Block<'a, R> {
    reader: &'a mut BufReader<R>,
    len: u64,
    /// Where the reader is in the block.
    at: u64,
    /// Where the TIFF structure starts; its offsets count from here.
    tiff_at: u64,
    little_endian: bool,
}

/// A directory entry.
struct Entry {
    tag: u16,
    kind: u16,
    count: u32,
    /// The value, or its offset if it takes more than 4 bytes.
    value: [u8; 4],
}

impl<'a, R: Read + Seek> Block<'a, R> {
    fn new(reader: &'a mut BufReader<R>, len: u64) -> Self {
        Self {
            reader,
            len,
            at: 0,
            tiff_at: 0,
            little_endian: false,
        }
    }

    fn read_tiff(&mut self) -> io::Result<Exif> {
        let mut exif = Exif::NONE;
        // The byte order, then the offset of the first directory.
        let Some(header) = self.read_at::<8>(0)? else {
            return Ok(exif);
        };

        self.little_endian = match &header[..4] {
            b"II*\0" => true,
            b"MM\0*" => false,
            _ => return Ok(exif),
        };
        let ifd = self.u32([header[4], header[5], header[6], header[7]]);

        let mut orientation = None;
        let mut exif_ifd = None;
        let mut gps_ifd = None;
        for index in 0..self.entry_count(ifd)? {
            let Some(entry) = self.entry(ifd, index)? else {
                break;
            };
            match entry.tag {
                // A SHORT, in the first two bytes of the value field.
                ORIENTATION_TAG => {
                    orientation = Some(self.u16([entry.value[0], entry.value[1]]).into());
                }
                EXIF_IFD_TAG => exif_ifd = Some(self.u32(entry.value)),
                GPS_IFD_TAG => gps_ifd = Some(self.u32(entry.value)),
                _ => {}
            }
            if orientation.is_some() && exif_ifd.is_some() && gps_ifd.is_some() {
                break;
            }
        }

        if let Some(orientation @ 1..=8) = orientation {
            exif.orientation = orientation;
        }
        // Before the position, which tends to be further into the block.
        if let Some(exif_ifd) = exif_ifd {
            exif.taken_at = self.read_taken_at(exif_ifd)?;
        }
        if let Some(gps_ifd) = gps_ifd
            && let Some(point) = self.read_geo_position(gps_ifd)?
        {
            exif.geo = Geo::At(point);
        }
        Ok(exif)
    }

    /// The date in the Exif directory at `ifd`.
    fn read_taken_at(&mut self, ifd: u32) -> io::Result<Option<TakenAt>> {
        for index in 0..self.entry_count(ifd)? {
            let Some(entry) = self.entry(ifd, index)? else {
                break;
            };
            if entry.tag != TAKEN_AT_TAG {
                continue;
            }
            if entry.kind != ASCII || (entry.count as usize) < TakenAt::EXIF_LEN {
                break;
            }
            let text = self.read_at(self.u32(entry.value).into())?;
            return Ok(text.and_then(|text| TakenAt::from_exif(&text)));
        }
        Ok(None)
    }

    /// The position in the GPS directory at `ifd`. Angles there are unsigned; the
    /// hemisphere is a letter in a separate entry, and without it the position
    /// is ambiguous, so `None`.
    fn read_geo_position(&mut self, ifd: u32) -> io::Result<Option<GeoPoint>> {
        let mut latitude_ref = None;
        let mut latitude_at = None;
        let mut longitude_ref = None;
        let mut longitude_at = None;
        for index in 0..self.entry_count(ifd)? {
            let Some(entry) = self.entry(ifd, index)? else {
                break;
            };
            // Degrees, minutes and seconds.
            let is_angle = entry.kind == RATIONAL && entry.count == 3;
            match entry.tag {
                LATITUDE_REF_TAG => latitude_ref = Some(entry.value[0]),
                LATITUDE_TAG if is_angle => latitude_at = Some(self.u32(entry.value)),
                LONGITUDE_REF_TAG => longitude_ref = Some(entry.value[0]),
                LONGITUDE_TAG if is_angle => longitude_at = Some(self.u32(entry.value)),
                _ => {}
            }
            if latitude_ref.is_some()
                && latitude_at.is_some()
                && longitude_ref.is_some()
                && longitude_at.is_some()
            {
                break;
            }
        }

        let latitude_sign = match latitude_ref {
            Some(b'N') => 1.,
            Some(b'S') => -1.,
            _ => return Ok(None),
        };
        let longitude_sign = match longitude_ref {
            Some(b'E') => 1.,
            Some(b'W') => -1.,
            _ => return Ok(None),
        };
        let (Some(latitude_at), Some(longitude_at)) = (latitude_at, longitude_at) else {
            return Ok(None);
        };
        let Some(latitude) = self.angle(latitude_at)? else {
            return Ok(None);
        };
        let Some(longitude) = self.angle(longitude_at)? else {
            return Ok(None);
        };
        Ok(GeoPoint::from_degrees(
            latitude_sign * latitude,
            longitude_sign * longitude,
        ))
    }

    /// The degrees, minutes and seconds at `offset`, in degrees.
    fn angle(&mut self, offset: u32) -> io::Result<Option<f64>> {
        let Some(bytes) = self.read_at::<24>(offset.into())? else {
            return Ok(None);
        };
        let mut degrees = 0.;
        for (rational, unit) in bytes.as_chunks::<8>().0.iter().zip([1., 60., 3600.]) {
            let [a, b, c, d, e, f, g, h] = *rational;
            let denominator = self.u32([e, f, g, h]);
            if denominator == 0 {
                return Ok(None);
            }
            degrees += f64::from(self.u32([a, b, c, d])) / f64::from(denominator) / unit;
        }
        Ok(Some(degrees))
    }

    /// How many entries the directory at `ifd` has; 0 if it can't be there.
    fn entry_count(&mut self, ifd: u32) -> io::Result<u16> {
        if u64::from(ifd) < HEADER_LEN {
            return Ok(0);
        }
        let count = self.read_at(ifd.into())?;
        Ok(count.map_or(0, |count| self.u16(count)))
    }

    fn entry(&mut self, ifd: u32, index: u16) -> io::Result<Option<Entry>> {
        let offset = u64::from(ifd) + 2 + u64::from(index) * ENTRY_LEN;
        let Some(bytes) = self.read_at::<12>(offset)? else {
            return Ok(None);
        };
        let [t0, t1, k0, k1, c0, c1, c2, c3, value @ ..] = bytes;
        Ok(Some(Entry {
            tag: self.u16([t0, t1]),
            kind: self.u16([k0, k1]),
            count: self.u32([c0, c1, c2, c3]),
            value,
        }))
    }

    /// The `N` bytes at `offset` in the TIFF structure. `None` if they aren't
    /// all in the block, or the file ends before them.
    fn read_at<const N: usize>(&mut self, offset: u64) -> io::Result<Option<[u8; N]>> {
        let start = self.tiff_at + offset;
        if start + N as u64 > self.len {
            return Ok(None);
        }
        // Both are sums of a few 32-bit offsets, far from overflowing.
        self.reader.seek_relative(start as i64 - self.at as i64)?;
        self.at = start;

        let mut bytes = [0; N];
        // Not `read_exact`: when it fails, how far it got is unknown, and `at`
        // has to stay right for `finish`.
        let mut filled = 0;
        while filled < N {
            match self.reader.read(&mut bytes[filled..]) {
                Ok(0) => return Ok(None),
                Ok(read) => {
                    filled += read;
                    self.at += read as u64;
                }
                Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
                Err(e) => return Err(e),
            }
        }
        Ok(Some(bytes))
    }

    /// Moves the reader past the block.
    fn finish(self) -> io::Result<()> {
        skip(self.reader, self.len - self.at)
    }

    fn u16(&self, bytes: [u8; 2]) -> u16 {
        if self.little_endian {
            u16::from_le_bytes(bytes)
        } else {
            u16::from_be_bytes(bytes)
        }
    }

    fn u32(&self, bytes: [u8; 4]) -> u32 {
        if self.little_endian {
            u32::from_le_bytes(bytes)
        } else {
            u32::from_be_bytes(bytes)
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;
    use crate::test_support::{GpsTiff, PARIS, paris, paris_taken_at, tiff};

    fn read(data: &[u8], len: u64) -> (Exif, Vec<u8>) {
        let mut reader = BufReader::new(Cursor::new([data, b"NEXT"].concat()));
        let exif = read_exif(&mut reader, len).unwrap();
        let mut rest = Vec::new();
        reader.read_to_end(&mut rest).unwrap();
        (exif, rest)
    }

    fn read_all(data: &[u8]) -> Exif {
        let (exif, rest) = read(data, data.len() as u64);
        assert_eq!(rest, b"NEXT");
        exif
    }

    #[test]
    fn reads_the_orientation_and_skips_the_rest() {
        let exif = read_all(&tiff(6));
        assert_eq!((exif.orientation, exif.geo), (6, Geo::None));
    }

    #[test]
    fn reads_little_endian() {
        let mut data = b"II*\0\x08\0\0\0\x01\0".to_vec();
        data.extend([0x12, 0x01, 3, 0, 1, 0, 0, 0, 8, 0, 0, 0]);
        assert_eq!(read_all(&data).orientation, 8);
    }

    #[test]
    fn falls_back_to_upright() {
        let data = tiff(6);
        // The entry runs past the structure.
        assert_eq!(
            read(&data, 25),
            (Exif::NONE, [&data[25..], b"NEXT"].concat())
        );
        assert_eq!(read_all(b"not a tiff"), Exif::NONE);
        assert_eq!(read_all(&tiff(9)), Exif::NONE);
    }

    #[test]
    fn swaps_sides_for_quarter_turns() {
        assert_eq!(upright((4, 3), 1), (4, 3));
        assert_eq!(upright((4, 3), 3), (4, 3));
        assert_eq!(upright((4, 3), 6), (3, 4));
        assert_eq!(upright((4, 3), 8), (3, 4));
    }

    #[test]
    fn reads_the_position_in_both_byte_orders_and_all_hemispheres() {
        for little_endian in [false, true] {
            for (latitude_ref, latitude_sign) in [(b'N', 1.), (b'S', -1.)] {
                for (longitude_ref, longitude_sign) in [(b'E', 1.), (b'W', -1.)] {
                    let data = GpsTiff {
                        little_endian,
                        latitude_ref,
                        longitude_ref,
                        ..PARIS
                    }
                    .build();
                    let point =
                        GeoPoint::from_degrees(latitude_sign * 48.8584, longitude_sign * 2.2945)
                            .unwrap();
                    let exif = read_all(&data);
                    assert_eq!((exif.orientation, exif.geo), (6, Geo::At(point)));
                }
            }
        }
    }

    #[test]
    fn reads_the_date_in_both_byte_orders() {
        for little_endian in [false, true] {
            let data = GpsTiff {
                little_endian,
                ..PARIS
            }
            .build();
            assert_eq!(read_all(&data).taken_at, paris_taken_at());
        }
    }

    #[test]
    fn a_missing_or_malformed_date_keeps_the_rest() {
        assert_eq!(read_all(&tiff(6)).taken_at, None);

        let blank = GpsTiff {
            taken_at: b"    :  :     :  :  ",
            ..PARIS
        }
        .build();
        // The Exif directory's offset, in the second entry.
        let mut far = PARIS.build();
        far[30..34].copy_from_slice(&u32::MAX.to_be_bytes());
        // The date's type, in the only entry of the Exif directory.
        let mut not_text = PARIS.build();
        not_text[54..56].copy_from_slice(&RATIONAL.to_be_bytes());
        for broken in [blank, far, not_text] {
            let exif = read_all(&broken);
            assert_eq!(
                (exif.orientation, exif.geo, exif.taken_at),
                (6, paris(), None)
            );
        }
    }

    #[test]
    fn the_edit_date_is_not_the_capture_date() {
        let mut data = b"MM\0*\0\0\0\x08\0\x01".to_vec();
        data.extend([0x01, 0x32, 0, 2, 0, 0, 0, 20, 0, 0, 0, 26]);
        data.extend([0; 4]);
        data.extend(b"2024:05:01 12:30:00\0");
        assert_eq!(read_all(&data).taken_at, None);
    }

    #[test]
    fn a_malformed_position_keeps_the_orientation() {
        let zero_denominator = GpsTiff {
            latitude: [(48, 1), (51, 0), (0, 1)],
            ..PARIS
        };
        let no_reference = GpsTiff {
            longitude_ref: 0,
            ..PARIS
        };
        let no_fix = GpsTiff {
            latitude: [(0, 1); 3],
            longitude: [(0, 1); 3],
            ..PARIS
        };
        let out_of_range = GpsTiff {
            latitude: [(91, 1), (0, 1), (0, 1)],
            ..PARIS
        };
        for broken in [zero_denominator, no_reference, no_fix, out_of_range] {
            let exif = read_all(&broken.build());
            assert_eq!((exif.orientation, exif.geo), (6, Geo::None));
        }
    }

    #[test]
    fn a_position_past_the_block_or_the_file_is_none() {
        let data = PARIS.build();
        let cut = &data[..data.len() - 1];
        assert_eq!(read_all(cut).geo, Geo::None);

        // The length promises more than the file has.
        let mut reader = BufReader::new(Cursor::new(cut));
        let exif = read_exif(&mut reader, 1000).unwrap();
        assert_eq!((exif.orientation, exif.geo), (6, Geo::None));

        // The GPS directory's offset, in the third entry.
        let mut far = data;
        far[42..46].copy_from_slice(&u32::MAX.to_be_bytes());
        let exif = read_all(&far);
        assert_eq!((exif.orientation, exif.geo), (6, Geo::None));
    }

    #[test]
    fn follows_the_prefix_to_the_structure() {
        let payload = [&6u32.to_be_bytes()[..], b"Exif\0\0", &PARIS.build()].concat();
        let len = payload.len() as u64;
        let mut reader = BufReader::new(Cursor::new([&payload[..], b"NEXT"].concat()));
        assert_eq!(read_prefixed_exif(&mut reader, len).unwrap().geo, paris());
        let mut rest = Vec::new();
        reader.read_to_end(&mut rest).unwrap();
        assert_eq!(rest, b"NEXT");

        let mut short = BufReader::new(Cursor::new(b"\0\0"));
        assert_eq!(read_prefixed_exif(&mut short, 2).unwrap(), Exif::NONE);
    }
}
