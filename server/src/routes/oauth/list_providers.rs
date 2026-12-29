use axum::{Json, extract::State};

use crate::{
    error::AppError,
    oauth::{self, OAuthProvider},
    state::AppState,
};

/// `GET /oauth/providers`. The enabled ones.
pub(super) async fn list_providers(
    State(state): State<AppState>,
) -> Result<Json<Vec<OAuthProvider>>, AppError> {
    Ok(Json(oauth::list_enabled_providers(&state.pool).await?))
}
