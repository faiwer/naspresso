use axum::{
    extract::{Request, State},
    http::header,
    middleware::Next,
    response::Response,
};

use super::cookie::{cleared_session_cookie, session_cookie, session_token};
use crate::{
    auth::{self, Session},
    error::AppError,
    state::AppState,
};

/// Who sent the request. A request extension, absent when nobody is signed in.
#[derive(Clone, Copy)]
pub(super) struct Identity {
    pub(super) user_id: i32,
}

/// Resolves the session cookie into an [`Identity`], and renews or clears the
/// cookie when needed. Lets anonymous requests through.
pub async fn load_session(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response, AppError> {
    let Some(token) = session_token(request.headers()) else {
        return Ok(next.run(request).await);
    };

    let secret = state.config.jwt_secret.as_bytes();
    let (user_id, cookie) = match auth::resume_session(&state.pool, secret, token).await {
        Session::Active { user_id } => (Some(user_id), None),
        Session::Renewed { user_id, token } => {
            (Some(user_id), Some(session_cookie(&state.config, &token)?))
        }
        Session::Ended => (None, Some(cleared_session_cookie(&state.config)?)),
    };

    if let Some(user_id) = user_id {
        request.extensions_mut().insert(Identity { user_id });
    }
    let mut response = next.run(request).await;
    if let Some(cookie) = cookie {
        // The handler may have set a cookie of its own.
        response.headers_mut().append(header::SET_COOKIE, cookie);
    }
    Ok(response)
}

/// Refuses anonymous requests. Runs inside [`load_session`].
pub async fn require_session(request: Request, next: Next) -> Result<Response, AppError> {
    if request.extensions().get::<Identity>().is_none() {
        return Err(AppError::Unauthorized);
    }
    Ok(next.run(request).await)
}
