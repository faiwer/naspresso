use axum::{
    extract::State,
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};

use super::cookie::cleared_session_cookie;
use crate::{error::AppError, state::AppState};

/// `POST /auth/logout`. Still `204` without a session.
pub(super) async fn logout(State(state): State<AppState>) -> Result<Response, AppError> {
    let cookie = cleared_session_cookie(&state.config)?;
    Ok((StatusCode::NO_CONTENT, [(header::SET_COOKIE, cookie)]).into_response())
}
