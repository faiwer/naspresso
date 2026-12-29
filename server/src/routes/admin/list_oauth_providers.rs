use axum::{Json, extract::State};

use crate::{
    error::AppError,
    oauth::{self, ProviderSettings},
    state::AppState,
};

/// `GET /admin/oauth-providers`. Only the configured ones, secrets included.
pub(super) async fn list_oauth_providers(
    State(state): State<AppState>,
) -> Result<Json<Vec<ProviderSettings>>, AppError> {
    Ok(Json(oauth::list_provider_settings(&state.pool).await?))
}
