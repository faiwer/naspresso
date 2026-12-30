use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgPool};

use super::{
    XyzBounds,
    mercator::{mercator_x_m_to_lon, mercator_y_m_to_lat},
};

/// The deepest zoom in `geo_clusters`.
const MAX_STORED_ZOOM: i32 = 17;

/// A tile with at least one photo.
pub struct Cluster {
    pub x: i32,
    pub y: i32,
    pub count: i32,
    /// The average position of the photos, in degrees.
    pub lat: f64,
    pub lng: f64,
    pub cover: Cover,
}

/// Any photo of a cluster, as it was when indexed.
#[derive(FromRow)]
pub struct Cover {
    /// Path of the directory the file is in, as in `storage::File`.
    pub location: String,
    pub name: String,
    /// Pixels, upright.
    pub width: i32,
    pub height: i32,
    pub modified_at: DateTime<Utc>,
}

#[derive(FromRow)]
struct ClusterRow {
    x: i32,
    y: i32,
    count: i32,
    center_x_m: f64,
    center_y_m: f64,
    #[sqlx(flatten)]
    cover: Cover,
}

impl From<ClusterRow> for Cluster {
    fn from(row: ClusterRow) -> Self {
        Self {
            x: row.x,
            y: row.y,
            count: row.count,
            lat: round_degrees(mercator_y_m_to_lat(row.center_y_m)),
            lng: round_degrees(mercator_x_m_to_lon(row.center_x_m)),
            cover: row.cover,
        }
    }
}

/// For zooms up to [`MAX_STORED_ZOOM`].
const STORED_CLUSTERS_SQL: &str = "
SELECT cluster.x, cluster.y, cluster.count,
       cluster.sum_x_m::float8 / cluster.count AS center_x_m,
       cluster.sum_y_m::float8 / cluster.count AS center_y_m,
       dirs.path AS location, cover.name, cover.width, cover.height,
       cover.modified_at
FROM geo_clusters AS cluster
CROSS JOIN LATERAL (
    SELECT dir_id, name, width, height, modified_at FROM files
    WHERE mercator && ST_TileEnvelope(cluster.z, cluster.x, cluster.y)
    LIMIT 1
) AS cover
JOIN dirs ON dirs.id = cover.dir_id
WHERE cluster.z = $1
  AND cluster.x BETWEEN $2 AND $3
  AND cluster.y BETWEEN $4 AND $5";

/// For deeper zooms, with the same columns and parameters.
const LIVE_CLUSTERS_SQL: &str = "
WITH tiles AS (
    SELECT mercator_tile_x(ST_X(mercator), $1) AS x,
           mercator_tile_y(ST_Y(mercator), $1) AS y,
           count(*)::int AS count,
           avg(ST_X(mercator)) AS center_x_m,
           avg(ST_Y(mercator)) AS center_y_m,
           min(id) AS cover_id
    FROM files
    -- `&&` compares bounding boxes, so two corner tiles stand for the area.
    WHERE mercator && ST_Collect(
        ST_TileEnvelope($1, $2, $4),
        ST_TileEnvelope($1, $3, $5)
    )
    GROUP BY 1, 2
)
SELECT tiles.x, tiles.y, tiles.count, tiles.center_x_m, tiles.center_y_m,
       dirs.path AS location, cover.name, cover.width, cover.height,
       cover.modified_at
FROM tiles
JOIN files AS cover ON cover.id = tiles.cover_id
JOIN dirs ON dirs.id = cover.dir_id
-- `&&` includes the edges, which may belong to the next tile.
WHERE tiles.x BETWEEN $2 AND $3
  AND tiles.y BETWEEN $4 AND $5";

/// The clusters inside `bounds`, in no particular order.
pub async fn list_clusters(pool: &PgPool, bounds: XyzBounds) -> Result<Vec<Cluster>, sqlx::Error> {
    let sql = if bounds.z <= MAX_STORED_ZOOM {
        STORED_CLUSTERS_SQL
    } else {
        LIVE_CLUSTERS_SQL
    };
    let rows: Vec<ClusterRow> = sqlx::query_as(sql)
        .bind(bounds.z)
        .bind(bounds.min_x)
        .bind(bounds.max_x)
        .bind(bounds.min_y)
        .bind(bounds.max_y)
        .fetch_all(pool)
        .await?;
    Ok(rows.into_iter().map(Cluster::from).collect())
}

/// To 5 decimals, like `media::GeoPoint`.
fn round_degrees(degrees: f64) -> f64 {
    (degrees * 1e5).round() / 1e5
}
