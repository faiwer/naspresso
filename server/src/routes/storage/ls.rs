use axum::{
    Json,
    extract::{Query, State},
    http::{HeaderMap, header},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use super::{
    cursor::{decode_cursor, encode_cursor},
    vault::open_vault,
};
use crate::{
    error::{AppError, ClientErrorCode},
    state::AppState,
    storage::{self, Encryption, Entry, EntryKey},
};

const DEFAULT_LIMIT: usize = 30;
const MAX_LIMIT: usize = 100;

#[derive(Deserialize)]
pub struct LsQuery {
    /// Directory inside `STORAGE`, e.g. `/a/b/c`. Defaults to the root.
    #[serde(default)]
    path: String,
    /// Page size, `1..=MAX_LIMIT`. Defaults to `DEFAULT_LIMIT`.
    limit: Option<usize>,
    /// `next_cursor` of the previous page; omitted for the first one.
    cursor: Option<String>,
}

#[derive(Serialize)]
pub struct LsResponse {
    items: Vec<Entry>,
    /// Pass back verbatim as `?cursor=` for the next page; `null` on the last one.
    next_cursor: Option<String>,
    /// Entries in the whole directory, across all pages.
    total: usize,
    /// `none` when `path` never enters an `.nped` directory. Otherwise `locked`
    /// or `unlocked`, from that directory's cookie.
    encryption: Encryption,
    /// When an unlocked directory locks again, Unix milliseconds. `null` otherwise.
    #[serde(with = "chrono::serde::ts_milliseconds_option")]
    lock_at: Option<DateTime<Utc>>,
}

/// `GET /storage/ls?path=/a/b/c&limit=30&cursor=…`: a page of the directory's
/// entries, directories first, then by name ignoring case.
pub async fn ls(
    State(state): State<AppState>,
    Query(query): Query<LsQuery>,
    headers: HeaderMap,
) -> Result<Json<LsResponse>, AppError> {
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT);
    if !(1..=MAX_LIMIT).contains(&limit) {
        return Err(AppError::bad_request(
            ClientErrorCode::BadRequest,
            format!("limit must be between 1 and {MAX_LIMIT}"),
        ));
    }
    let after = query.cursor.as_deref().map(decode_cursor).transpose()?;

    let dir = storage::resolve(&state.config.storage, &query.path).await?;
    let opened = open_vault(
        &query.path,
        headers
            .get(header::COOKIE)
            .and_then(|value| value.to_str().ok()),
        state.config.npe_seal_key.as_bytes(),
    );
    let previews = state.previews.clone();
    let page = storage::list_dir(
        &dir,
        storage::to_location(&query.path),
        after,
        limit,
        opened.key,
        move |path, modified| previews.is_fresh(path, modified),
    )
    .await?;
    let next_cursor = match page.entries.last() {
        Some(last) if page.has_more => Some(encode_cursor(&EntryKey::of(last))),
        _ => None,
    };

    let pending = page.pending;
    if !pending.is_empty() {
        // Detached on purpose: dropping the handle does not cancel the write.
        std::mem::drop(tokio::task::spawn_blocking(move || {
            storage::write_records(pending);
        }));
    }

    Ok(Json(LsResponse {
        items: page.entries,
        next_cursor,
        total: page.total,
        encryption: opened.encryption,
        lock_at: opened.lock_at,
    }))
}

#[cfg(test)]
mod tests {
    use axum::{body::to_bytes, response::IntoResponse};
    use media::{Geo, GeoPoint, TakenAt};

    use super::*;

    #[tokio::test]
    async fn a_position_is_an_object_and_its_absence_a_string() {
        let point = GeoPoint::from_degrees(-33.5, 151.25).unwrap();
        let body = Json([Geo::None, Geo::Unknown, Geo::At(point)])
            .into_response()
            .into_body();
        let json = to_bytes(body, 1024).await.unwrap();
        let expected = format!(
            r#"["none","unknown",{{"lat":{},"lng":{},"country":"AU"}}]"#,
            point.latitude(),
            point.longitude(),
        );
        assert_eq!(json, expected);
    }

    #[tokio::test]
    async fn a_capture_date_has_no_time_zone() {
        let taken_at = TakenAt::from_exif(b"2024:05:01 12:30:00");
        let body = Json([taken_at, None]).into_response().into_body();
        let json = to_bytes(body, 1024).await.unwrap();
        assert_eq!(json, r#"["2024-05-01T12:30:00",null]"#);
    }
}
