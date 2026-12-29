use axum::{
    Json,
    extract::State,
    http::header,
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use super::cookie::session_cookie;
use crate::{
    auth::{self, SignedIn},
    error::AppError,
    state::AppState,
};

#[derive(Deserialize)]
pub(super) struct LoginRequest {
    /// Login or email.
    identifier: String,
    password: String,
}

/// `POST /auth/login`. Sets the session cookie and returns the user.
pub(super) async fn login(
    State(state): State<AppState>,
    Json(body): Json<LoginRequest>,
) -> Result<Response, AppError> {
    let SignedIn { user, token } = auth::sign_in(
        &state.pool,
        state.config.jwt_secret.as_bytes(),
        &body.identifier,
        body.password,
    )
    .await?;

    let cookie = session_cookie(&state.config, &token)?;
    Ok(([(header::SET_COOKIE, cookie)], Json(user)).into_response())
}
