use chrono::NaiveDateTime;
use sqlx::{FromRow, PgPool};

use super::XyzTile;

/// A photo's place in the order: newest first, then by id. A page starts right
/// after one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, FromRow)]
pub struct PhotoKey {
    /// When it was taken, or modified if that's unknown.
    pub sorted_at: NaiveDateTime,
    pub id: i32,
}

/// One page of a tile's photos.
pub struct PhotoPage {
    /// Location and name of each photo.
    pub photos: Vec<(String, String)>,
    /// The last of `photos`, when there are more after it.
    pub next: Option<PhotoKey>,
}

#[derive(FromRow)]
struct PhotoRow {
    #[sqlx(flatten)]
    key: PhotoKey,
    location: String,
    name: String,
}

/// Without a zone, Postgres would compare the two in the session's one.
const SORTED_AT: &str = "COALESCE(files.taken_at, files.modified_at AT TIME ZONE 'UTC')";

/// Up to `limit` photos of `tile`, starting after `after`.
pub async fn list_photos(
    pool: &PgPool,
    tile: XyzTile,
    after: Option<PhotoKey>,
    limit: usize,
) -> Result<PhotoPage, sqlx::Error> {
    let after_filter = if after.is_some() {
        format!("AND ({SORTED_AT}, files.id) < ($5, $6)")
    } else {
        String::new()
    };
    let sql = format!(
        "SELECT files.id, dirs.path AS location, files.name, {SORTED_AT} AS sorted_at
         FROM files
         JOIN dirs ON dirs.id = files.dir_id
         WHERE files.mercator && ST_TileEnvelope($1, $2, $3)
           -- `&&` includes the edges. This makes the result agree with `count`.
           AND mercator_tile_x(ST_X(files.mercator), $1) = $2
           AND mercator_tile_y(ST_Y(files.mercator), $1) = $3
           {after_filter}
         ORDER BY sorted_at DESC, files.id DESC
         LIMIT $4"
    );
    let mut query = sqlx::query_as(&sql)
        .bind(tile.z)
        .bind(tile.x)
        .bind(tile.y)
        // One more tells whether there's a next page.
        .bind(limit as i64 + 1);
    if let Some(after) = after {
        query = query.bind(after.sorted_at).bind(after.id);
    }
    let mut rows: Vec<PhotoRow> = query.fetch_all(pool).await?;

    let has_more = rows.len() > limit;
    rows.truncate(limit);

    Ok(PhotoPage {
        next: rows.last().filter(|_| has_more).map(|row| row.key),
        photos: rows
            .into_iter()
            .map(|row| (row.location, row.name))
            .collect(),
    })
}
