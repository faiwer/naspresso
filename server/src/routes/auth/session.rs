use axum::{
    extract::{Request, State},
    http::header,
    middleware::Next,
    response::Response,
};

use super::cookie::{cleared_session_cookie, session_cookie, session_token, sets_session_cookie};
use crate::{
    auth::{self, Claims, Session},
    error::AppError,
    state::AppState,
    user::Permissions,
};

/// Who sent the request, as the session token says. A request extension, absent
/// when nobody is signed in.
#[derive(Clone)]
pub(in crate::routes) struct Identity {
    pub(in crate::routes) user_id: i32,
    pub(super) name: String,
    permissions: Permissions,
}

impl From<Claims> for Identity {
    fn from(claims: Claims) -> Self {
        Self {
            user_id: claims.sub,
            permissions: claims.permissions(),
            name: claims.name,
        }
    }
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
    let (claims, cookie) = match auth::resume_session(&state.pool, secret, token).await {
        Session::Active(claims) => (Some(claims), None),
        Session::Renewed { claims, token } => {
            (Some(claims), Some(session_cookie(&state.config, &token)?))
        }
        Session::Ended => (None, Some(cleared_session_cookie(&state.config)?)),
    };

    if let Some(claims) = claims {
        request.extensions_mut().insert(Identity::from(claims));
    }
    let mut response = next.run(request).await;
    // A session cookie set by the handler is newer than this one.
    if let Some(cookie) = cookie
        && !sets_session_cookie(response.headers())
    {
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

/// Refuses users without `permission`. Runs inside [`load_session`].
pub async fn require_permission(
    State(permission): State<Permissions>,
    request: Request,
    next: Next,
) -> Result<Response, AppError> {
    let Some(identity) = request.extensions().get::<Identity>() else {
        return Err(AppError::Unauthorized);
    };
    if !identity.permissions.contains(permission) {
        return Err(AppError::Forbidden);
    }
    Ok(next.run(request).await)
}
