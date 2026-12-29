use axum::http::{HeaderMap, HeaderValue, header};

use crate::{
    auth::SESSION_LIFETIME,
    config::Config,
    error::AppError,
    routes::cookie::{cookie_value, set_cookie},
};

const SESSION_COOKIE: &str = "naspresso-session";

pub(super) fn session_cookie(config: &Config, token: &str) -> Result<HeaderValue, AppError> {
    set_cookie(
        config,
        SESSION_COOKIE,
        token,
        SESSION_LIFETIME.num_seconds(),
    )
}

/// Tells the browser to drop the session cookie.
pub(super) fn cleared_session_cookie(config: &Config) -> Result<HeaderValue, AppError> {
    set_cookie(config, SESSION_COOKIE, "", 0)
}

pub(super) fn session_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|header| header.to_str().ok())
        .find_map(|header| cookie_value(header, SESSION_COOKIE))
}
