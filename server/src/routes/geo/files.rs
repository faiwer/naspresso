use axum::{
    Json,
    extract::{Query, State, rejection::QueryRejection},
};
use serde::{Deserialize, Serialize};

use super::cursor::{decode_cursor, encode_cursor};
use crate::{
    error::{AppError, ClientErrorCode},
    geo::{self, XyzTile},
    state::AppState,
    storage::{self, Entry},
};

const DEFAULT_LIMIT: usize = 30;
const MAX_LIMIT: usize = 100;

#[derive(Deserialize)]
pub struct FilesQuery {
    z: i32,
    x: i32,
    y: i32,
    /// Page size, `1..=MAX_LIMIT`. Defaults to `DEFAULT_LIMIT`.
    limit: Option<usize>,
    /// `next_cursor` of the previous page; omitted for the first one.
    cursor: Option<String>,
}

#[derive(Serialize)]
pub struct FilesResponse {
    /// Can be shorter than the limit, or empty, even when there's a next page:
    /// photos that are gone from the disk are skipped.
    items: Vec<Entry>,
    /// Pass back verbatim as `?cursor=` for the next page; `null` on the last one.
    next_cursor: Option<String>,
}

/// `GET /geo/files?z=8&x=129&y=88&limit=30&cursor=…`: a page of the photos in
/// one tile, newest first.
pub async fn files(
    State(state): State<AppState>,
    query: Result<Query<FilesQuery>, QueryRejection>,
) -> Result<Json<FilesResponse>, AppError> {
    let Query(query) = query?;
    let tile = XyzTile::new(query.z, query.x, query.y)?;
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT);
    if !(1..=MAX_LIMIT).contains(&limit) {
        return Err(AppError::bad_request(
            ClientErrorCode::BadRequest,
            format!("limit must be between 1 and {MAX_LIMIT}"),
        ));
    }
    let after = query.cursor.as_deref().map(decode_cursor).transpose()?;

    let page = geo::list_photos(&state.pool, tile, after, limit).await?;
    let previews = state.previews.clone();
    let read = storage::read_files(&state.config.storage, page.photos, move |path, modified| {
        previews.is_fresh(path, modified)
    })
    .await?;

    let pending = read.pending;
    if !pending.is_empty() {
        // Detached on purpose: dropping the handle does not cancel the write.
        std::mem::drop(tokio::task::spawn_blocking(move || {
            storage::write_records(pending);
        }));
    }

    Ok(Json(FilesResponse {
        items: read.entries,
        next_cursor: page.next.as_ref().map(encode_cursor),
    }))
}
