use std::path::Path;

use axum::{
    Json,
    extract::{Query, State, rejection::QueryRejection},
};
use serde::{Deserialize, Serialize};

use crate::{
    error::AppError,
    geo::{self, Cluster, Cover, XyzBounds},
    preview::PreviewCache,
    state::AppState,
};

/// An area in tiles. The bounds are inclusive.
#[derive(Deserialize)]
pub struct ClustersQuery {
    z: i32,
    min_x: i32,
    min_y: i32,
    max_x: i32,
    max_y: i32,
}

#[derive(Serialize)]
pub struct ClusterResponse {
    x: i32,
    y: i32,
    count: i32,
    lat: f64,
    lng: f64,
    cover: CoverResponse,
}

#[derive(Serialize)]
struct CoverResponse {
    location: String,
    name: String,
    width: i32,
    height: i32,
    /// Whether previews are cached. Only a hint for the load order: it trusts
    /// the indexed modification time.
    has_preview: bool,
}

/// `GET /geo/clusters?z=8&min_x=120&min_y=80&max_x=160&max_y=103`: the tiles of
/// the area that have photos.
pub async fn clusters(
    State(state): State<AppState>,
    query: Result<Query<ClustersQuery>, QueryRejection>,
) -> Result<Json<Vec<ClusterResponse>>, AppError> {
    let Query(query) = query?;
    let bounds = XyzBounds::new(
        query.z,
        (query.min_x, query.min_y),
        (query.max_x, query.max_y),
    )?;
    let clusters = geo::list_clusters(&state.pool, bounds).await?;

    // One blocking-pool handoff for all the `stat`s.
    let response = tokio::task::spawn_blocking(move || {
        clusters
            .into_iter()
            .map(|cluster| to_response(cluster, &state.config.storage, &state.previews))
            .collect()
    })
    .await
    .map_err(anyhow::Error::from)?;
    Ok(Json(response))
}

fn to_response(cluster: Cluster, storage: &Path, previews: &PreviewCache) -> ClusterResponse {
    let has_preview = has_preview(&cluster.cover, storage, previews);
    let cover = cluster.cover;
    ClusterResponse {
        x: cluster.x,
        y: cluster.y,
        count: cluster.count,
        lat: cluster.lat,
        lng: cluster.lng,
        cover: CoverResponse {
            location: cover.location,
            name: cover.name,
            width: cover.width,
            height: cover.height,
            has_preview,
        },
    }
}

fn has_preview(cover: &Cover, storage: &Path, previews: &PreviewCache) -> bool {
    // Joining an absolute path would drop `storage`.
    let dir = storage.join(cover.location.trim_start_matches('/'));
    previews.is_fresh(&dir.join(&cover.name), cover.modified_at.into())
}
