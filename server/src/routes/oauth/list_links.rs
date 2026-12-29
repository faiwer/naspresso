use axum::{Extension, Json, extract::State};

use crate::{
    error::AppError,
    oauth::{self, OAuthLink},
    routes::auth::Identity,
    state::AppState,
};

/// `GET /oauth/links`. The caller's connected accounts.
pub(super) async fn list_links(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> Result<Json<Vec<OAuthLink>>, AppError> {
    let links = oauth::list_links(&state.pool, identity.user_id).await?;
    Ok(Json(links))
}
