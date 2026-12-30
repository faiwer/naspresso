//! Opaque `/geo/files` page cursor: `[u8 sort tag][i64 microseconds][i32 id]`,
//! little-endian, base64url without padding. The tag pins a cursor to the order
//! it was issued for.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::DateTime;

use crate::{
    error::{AppError, ClientErrorCode},
    geo::PhotoKey,
};

/// Newest first, then by id. The only order so far.
const SORT_BY_DATE: u8 = 0;

pub(super) fn encode_cursor(key: &PhotoKey) -> String {
    let mut buf = vec![SORT_BY_DATE];
    // Postgres stores whole microseconds too, so nothing is lost.
    buf.extend(key.sorted_at.and_utc().timestamp_micros().to_le_bytes());
    buf.extend(key.id.to_le_bytes());
    URL_SAFE_NO_PAD.encode(buf)
}

pub(super) fn decode_cursor(cursor: &str) -> Result<PhotoKey, AppError> {
    parse_cursor(cursor)
        .ok_or_else(|| AppError::bad_request(ClientErrorCode::BadRequest, "malformed cursor"))
}

fn parse_cursor(cursor: &str) -> Option<PhotoKey> {
    let bytes = URL_SAFE_NO_PAD.decode(cursor).ok()?;
    let (micros, id) = bytes.strip_prefix(&[SORT_BY_DATE])?.split_first_chunk()?;
    Some(PhotoKey {
        sorted_at: DateTime::from_timestamp_micros(i64::from_le_bytes(*micros))?.naive_utc(),
        id: i32::from_le_bytes(id.try_into().ok()?),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips() {
        for (micros, id) in [
            (1_714_566_600_123_456, 42),
            (0, 1),
            // Before 1970.
            (-1, 7),
            (-631_152_000_000_001, i32::MAX),
        ] {
            let key = PhotoKey {
                sorted_at: DateTime::from_timestamp_micros(micros).unwrap().naive_utc(),
                id,
            };
            assert_eq!(decode_cursor(&encode_cursor(&key)).unwrap(), key);
        }
    }

    #[test]
    fn rejects_garbage() {
        let encode = |bytes: &[u8]| URL_SAFE_NO_PAD.encode(bytes);
        let mut other_sort = [0; 13];
        other_sort[0] = 1;
        let mut impossible_date = [0; 13];
        impossible_date[1..9].copy_from_slice(&i64::MAX.to_le_bytes());

        for cursor in [
            "not base64!".to_owned(),
            String::new(),
            encode(&[SORT_BY_DATE]),
            encode(&[SORT_BY_DATE; 12]),
            encode(&[SORT_BY_DATE; 14]),
            encode(&other_sort),
            encode(&impossible_date),
        ] {
            assert!(
                matches!(decode_cursor(&cursor), Err(AppError::BadRequest { .. })),
                "{cursor:?}"
            );
        }
    }
}
