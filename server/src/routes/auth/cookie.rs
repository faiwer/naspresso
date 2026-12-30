use axum::http::{HeaderMap, HeaderValue, header};
use chrono::Utc;

use crate::{
    auth::{self, AuthError, Claims, SESSION_LIFETIME},
    config::Config,
    error::AppError,
    routes::cookie::{cookie_value, set_cookie},
    user::User,
};

const SESSION_COOKIE: &str = "naspresso-session";

pub(in crate::routes) fn session_cookie(
    config: &Config,
    token: &str,
) -> Result<HeaderValue, AppError> {
    set_cookie(
        config,
        SESSION_COOKIE,
        token,
        SESSION_LIFETIME.num_seconds(),
    )
}

/// For users who changed something about themselves that the session carries.
pub(in crate::routes) fn renewed_session_cookie(
    config: &Config,
    user: &User,
) -> Result<HeaderValue, AppError> {
    let claims = Claims::new(user.id, user.name.clone(), user.permissions(), Utc::now());
    let token =
        auth::issue_token(config.jwt_secret.as_bytes(), &claims).map_err(AuthError::from)?;
    session_cookie(config, &token)
}

/// Tells the browser to drop the session cookie.
pub(super) fn cleared_session_cookie(config: &Config) -> Result<HeaderValue, AppError> {
    set_cookie(config, SESSION_COOKIE, "", 0)
}

/// Whether a response already sets or clears the session cookie.
pub(super) fn sets_session_cookie(headers: &HeaderMap) -> bool {
    headers
        .get_all(header::SET_COOKIE)
        .iter()
        .filter_map(|header| header.to_str().ok())
        .filter_map(|header| header.split_once('='))
        .any(|(name, _)| name == SESSION_COOKIE)
}

pub(super) fn session_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|header| header.to_str().ok())
        .find_map(|header| cookie_value(header, SESSION_COOKIE))
}
