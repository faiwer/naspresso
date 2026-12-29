use axum::http::{HeaderMap, HeaderValue, header};

use crate::{
    config::Config,
    error::AppError,
    oauth::FLOW_LIFETIME,
    routes::cookie::{cookie_value, set_cookie},
};

const FLOW_COOKIE: &str = "naspresso-oauth";

pub(super) fn flow_cookie(config: &Config, token: &str) -> Result<HeaderValue, AppError> {
    set_cookie(config, FLOW_COOKIE, token, FLOW_LIFETIME.num_seconds())
}

/// Tells the browser to drop the flow cookie.
pub(super) fn cleared_flow_cookie(config: &Config) -> Result<HeaderValue, AppError> {
    set_cookie(config, FLOW_COOKIE, "", 0)
}

pub(super) fn flow_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|header| header.to_str().ok())
        .find_map(|header| cookie_value(header, FLOW_COOKIE))
}
