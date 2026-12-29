use axum::{
    Extension,
    extract::{Path, State},
    http::StatusCode,
};

use crate::{
    error::AppError,
    oauth::{self, OAuthProvider},
    routes::auth::Identity,
    state::AppState,
};

/// `DELETE /oauth/links/{provider}/{provider_user_id}`. Only the caller's own.
/// Still `204` when there is no such link.
pub(super) async fn delete_link(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Path((provider, provider_user_id)): Path<(OAuthProvider, String)>,
) -> Result<StatusCode, AppError> {
    oauth::delete_link(&state.pool, identity.user_id, provider, &provider_user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
