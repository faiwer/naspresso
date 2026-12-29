use axum::{
    Json,
    extract::{Path, State},
};
use serde::Deserialize;

use crate::{
    error::AppError,
    oauth::{self, OAuthProvider, ProviderSettings},
    state::AppState,
    validation::FieldErrors,
};

#[derive(Deserialize)]
pub(super) struct SaveOAuthProviderRequest {
    client_id: String,
    client_secret: String,
    enabled: bool,
}

/// `PUT /admin/oauth-providers/{provider}`. Returns the saved settings.
pub(super) async fn save_oauth_provider(
    State(state): State<AppState>,
    Path(provider): Path<OAuthProvider>,
    Json(body): Json<SaveOAuthProviderRequest>,
) -> Result<Json<ProviderSettings>, AppError> {
    let mut errors = FieldErrors::default();
    let client_id = errors.check(oauth::parse_client_id(&body.client_id).map(Some))?;
    let client_secret = errors.check(oauth::parse_client_secret(&body.client_secret).map(Some))?;
    errors.into_result()?;

    let settings = ProviderSettings {
        provider,
        client_id: client_id.unwrap_or_default(),
        client_secret: client_secret.unwrap_or_default(),
        enabled: body.enabled,
    };
    oauth::save_provider_settings(&state.pool, &settings).await?;
    Ok(Json(settings))
}
