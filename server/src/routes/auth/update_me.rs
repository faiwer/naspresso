use axum::{
    Extension, Json,
    extract::State,
    http::header,
    response::{IntoResponse, Response},
};
use chrono::Utc;
use serde::Deserialize;

use super::{cookie::session_cookie, session::Identity};
use crate::{
    auth::{self, AuthError, Claims},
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
    let claims = Claims::new(user.id, user.name.clone(), user.permissions(), Utc::now());
    let token =
        auth::issue_token(state.config.jwt_secret.as_bytes(), &claims).map_err(AuthError::from)?;
    let cookie = session_cookie(&state.config, &token)?;
    Ok(([(header::SET_COOKIE, cookie)], Json(user)).into_response())
}
