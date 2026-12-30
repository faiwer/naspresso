//! When a photo was taken, packed in 4 bytes: seconds since 1950.

use std::num::NonZeroU32;

use chrono::{NaiveDate, NaiveDateTime, NaiveTime, TimeDelta};
use serde::Serialize;

const EPOCH: NaiveDateTime =
    NaiveDateTime::new(NaiveDate::from_ymd_opt(1950, 1, 1).unwrap(), NaiveTime::MIN);

/// The camera's local time; its time zone isn't known.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(into = "NaiveDateTime")]
pub struct TakenAt(NonZeroU32);

impl TakenAt {
    /// The length of an EXIF date without its terminating NUL.
    pub const EXIF_LEN: usize = 19;

    /// Parses `YYYY:MM:DD HH:MM:SS`. `None` if it's malformed, not a real date,
    /// or doesn't fit: the range is from 1950, less its first second, to 2086.
    pub fn from_exif(text: &[u8; Self::EXIF_LEN]) -> Option<Self> {
        let separators = [text[4], text[7], text[10], text[13], text[16]];
        if separators != *b":: ::" {
            return None;
        }
        let number = |from: usize, to: usize| {
            text[from..to].iter().try_fold(0, |number, byte| {
                byte.is_ascii_digit()
                    .then(|| number * 10 + u32::from(byte - b'0'))
            })
        };
        let year = i32::try_from(number(0, 4)?).ok()?;
        let time = NaiveDate::from_ymd_opt(year, number(5, 7)?, number(8, 10)?)?.and_hms_opt(
            number(11, 13)?,
            number(14, 16)?,
            number(17, 19)?,
        )?;
        Self::from_seconds(u32::try_from((time - EPOCH).num_seconds()).ok()?)
    }

    /// `None` for 0, which stands for a missing date.
    pub fn from_seconds(seconds: u32) -> Option<Self> {
        NonZeroU32::new(seconds).map(Self)
    }

    /// Seconds since 1950, never 0.
    pub fn seconds(self) -> u32 {
        self.0.get()
    }
}

impl From<TakenAt> for NaiveDateTime {
    fn from(taken_at: TakenAt) -> Self {
        EPOCH + TimeDelta::seconds(taken_at.seconds().into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_date_to_the_second() {
        for (text, expected) in [
            (b"1950:01:01 00:00:01", "1950-01-01T00:00:01"),
            (b"2024:02:29 23:59:59", "2024-02-29T23:59:59"),
            (b"2086:01:01 00:00:00", "2086-01-01T00:00:00"),
        ] {
            let taken_at = TakenAt::from_exif(text).unwrap();
            assert_eq!(TakenAt::from_seconds(taken_at.seconds()), Some(taken_at));
            assert_eq!(
                NaiveDateTime::from(taken_at),
                expected.parse::<NaiveDateTime>().unwrap()
            );
        }
    }

    #[test]
    fn rejects_blank_malformed_and_out_of_range_dates() {
        for text in [
            b"                   ",
            b"    :  :     :  :  ",
            b"0000:00:00 00:00:00",
            b"2024-05-01 12:30:00",
            b"2024:05:01T12:30:00",
            b"2024:05:01 12:30:0x",
            b"+024:05:01 12:30:00",
            b"2023:02:29 12:30:00",
            b"2024:05:01 24:00:00",
            b"1949:12:31 23:59:59",
            b"1950:01:01 00:00:00",
            b"2087:01:01 00:00:00",
        ] {
            assert_eq!(TakenAt::from_exif(text), None);
        }
    }
}
