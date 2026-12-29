use axum::{Extension, Json, extract::State, http::StatusCode};
use serde::Deserialize;

use super::session::Identity;
use crate::{error::AppError, state::AppState, user, validation::FieldErrors};

#[derive(Deserialize)]
pub(super) struct ChangePasswordRequest {
    current_password: String,
    /// The new one.
    password: String,
}

/// `POST /auth/me/password`. Existing sessions stay valid.
pub(super) async fn change_password(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Json(body): Json<ChangePasswordRequest>,
) -> Result<StatusCode, AppError> {
    let current =
        user::check_current_password(&state.pool, identity.user_id, body.current_password).await;

    let mut errors = FieldErrors::default();
    errors.check(current.map(Some))?;
    errors.check(user::check_password(&body.password).map(Some))?;
    errors.into_result()?;

    user::set_password(&state.pool, identity.user_id, body.password).await?;
    Ok(StatusCode::NO_CONTENT)
}
