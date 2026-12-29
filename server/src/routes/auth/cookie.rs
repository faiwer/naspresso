use axum::http::{HeaderMap, HeaderValue, header};

use crate::{
    auth::SESSION_LIFETIME,
    config::Config,
    error::AppError,
    routes::cookie::{cookie_value, set_cookie},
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
