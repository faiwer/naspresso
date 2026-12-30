use axum::{
    Extension, Json,
    extract::State,
    http::header,
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use super::{cookie::renewed_session_cookie, session::Identity};
use crate::{
    error::AppError,
    state::AppState,
    user::{self, ProfileUpdate},
    validation::FieldErrors,
};

/// An omitted field stays as it is.
#[derive(Deserialize)]
pub(super) struct UpdateMeRequest {
    name: Option<String>,
    /// Blank removes the email.
    email: Option<String>,
}

/// `PATCH /auth/me`. Returns the updated user, and a new session cookie when the
/// name in the current one is outdated.
pub(super) async fn update_me(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Json(body): Json<UpdateMeRequest>,
) -> Result<Response, AppError> {
    let mut errors = FieldErrors::default();
    let name = errors.check(body.name.as_deref().map(user::parse_name).transpose())?;
    let email = errors.check(body.email.as_deref().map(user::parse_email).transpose())?;
    errors.into_result()?;

    let update = ProfileUpdate { name, email };
    let user = user::update_profile(&state.pool, identity.user_id, update).await?;
    if user.name == identity.name {
        return Ok(Json(user).into_response());
    }

    // Actualize the new name in the session cookie.
    let cookie = renewed_session_cookie(&state.config, &user)?;
    Ok(([(header::SET_COOKIE, cookie)], Json(user)).into_response())
}
