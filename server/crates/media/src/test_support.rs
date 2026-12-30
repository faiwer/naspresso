//! Fixtures and a reader that counts what it hands out, to check the walkers
//! skip rather than read.

use std::{
    cell::Cell,
    io::{self, BufReader, Cursor, Read, Seek, SeekFrom},
    rc::Rc,
};

use crate::{
    geo::{Geo, GeoPoint},
    probe::SNIFF_LEN,
    taken_at::TakenAt,
};

/// A [`Cursor`] that adds every byte it returns to a shared counter.
pub struct CountingReader {
    inner: Cursor<Vec<u8>>,
    read: Rc<Cell<usize>>,
}

impl Read for CountingReader {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.read.set(self.read.get() + n);
        Ok(n)
    }
}

impl Seek for CountingReader {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.inner.seek(pos)
    }
}

/// `data` behind a page-sized buffer, like a probed file, and the count of
/// bytes read from it.
pub fn page_reader(data: Vec<u8>) -> (BufReader<CountingReader>, Rc<Cell<usize>>) {
    let read = Rc::new(Cell::new(0));
    let reader = CountingReader {
        inner: Cursor::new(data),
        read: Rc::clone(&read),
    };
    (BufReader::with_capacity(SNIFF_LEN, reader), read)
}

/// A big-endian TIFF structure, as EXIF blocks hold, whose first directory
/// has `orientation` after another tag.
pub fn tiff(orientation: u16) -> Vec<u8> {
    let mut data = b"MM\0*\0\0\0\x08\0\x02".to_vec();
    data.extend([0x01, 0x0F, 0, 2, 0, 0, 0, 4, b'A', b'B', b'C', 0]);
    data.extend([0x01, 0x12, 0, 3, 0, 0, 0, 1]);
    data.extend(orientation.to_be_bytes());
    data.extend([0, 0, 0, 0, 0, 0]);
    data
}

/// A TIFF structure of orientation 6 with an Exif and a GPS directory. Angles
/// are degrees, minutes and seconds, as fractions.
pub struct GpsTiff {
    pub little_endian: bool,
    pub latitude_ref: u8,
    pub latitude: [(u32, u32); 3],
    pub longitude_ref: u8,
    pub longitude: [(u32, u32); 3],
    pub taken_at: &'static [u8; TakenAt::EXIF_LEN],
}

/// 48.8584° N, 2.2945° E, on May 1, 2024 at 12:30.
pub const PARIS: GpsTiff = GpsTiff {
    little_endian: false,
    latitude_ref: b'N',
    latitude: [(48, 1), (51, 1), (3024, 100)],
    longitude_ref: b'E',
    longitude: [(2, 1), (17, 1), (402, 10)],
    taken_at: b"2024:05:01 12:30:00",
};

/// The position in [`PARIS`].
pub fn paris() -> Geo {
    Geo::At(GeoPoint::from_degrees(48.8584, 2.2945).unwrap())
}

/// The date in [`PARIS`].
pub fn paris_taken_at() -> Option<TakenAt> {
    let taken_at = TakenAt::from_exif(PARIS.taken_at);
    assert!(taken_at.is_some());
    taken_at
}

impl GpsTiff {
    /// Where [`Self::build`] puts the Exif directory.
    pub const EXIF_IFD: u32 = 50;
    /// Where [`Self::build`] puts the GPS directory.
    pub const GPS_IFD: u32 = 88;

    pub fn build(&self) -> Vec<u8> {
        const TAKEN_AT: u32 = 68;
        const LATITUDE: u32 = 142;
        const LONGITUDE: u32 = 166;
        let short = |value: u16| {
            if self.little_endian {
                value.to_le_bytes()
            } else {
                value.to_be_bytes()
            }
        };
        let long = |value: u32| {
            if self.little_endian {
                value.to_le_bytes()
            } else {
                value.to_be_bytes()
            }
        };
        let entry = |tag: u16, kind: u16, count: u32, value: [u8; 4]| {
            [&short(tag)[..], &short(kind), &long(count), &value].concat()
        };
        let [o0, o1] = short(6);

        let mut data = if self.little_endian {
            b"II*\0".to_vec()
        } else {
            b"MM\0*".to_vec()
        };
        data.extend(long(8));
        data.extend(short(3));
        data.extend(entry(0x0112, 3, 1, [o0, o1, 0, 0]));
        data.extend(entry(0x8769, 4, 1, long(Self::EXIF_IFD)));
        data.extend(entry(0x8825, 4, 1, long(Self::GPS_IFD)));
        data.extend([0; 4]);
        data.extend(short(1));
        data.extend(entry(0x9003, 2, 20, long(TAKEN_AT)));
        data.extend([0; 4]);
        data.extend(self.taken_at);
        data.push(0);
        data.extend(short(4));
        data.extend(entry(1, 2, 2, [self.latitude_ref, 0, 0, 0]));
        data.extend(entry(2, 5, 3, long(LATITUDE)));
        data.extend(entry(3, 2, 2, [self.longitude_ref, 0, 0, 0]));
        data.extend(entry(4, 5, 3, long(LONGITUDE)));
        data.extend([0; 4]);
        for (numerator, denominator) in self.latitude.into_iter().chain(self.longitude) {
            data.extend(long(numerator));
            data.extend(long(denominator));
        }
        data
    }
}
