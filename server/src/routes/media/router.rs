use axum::{Router, routing::get};

use super::{peek, preview};
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/media/peek/{width}/{height}/{*file}", get(peek::peek))
        .route("/media/preview/{size}/{*file}", get(preview::preview))
}
