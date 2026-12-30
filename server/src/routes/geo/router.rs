use axum::{Router, routing::get};

use super::{clusters, files};
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/geo/clusters", get(clusters::clusters))
        .route("/geo/files", get(files::files))
}
