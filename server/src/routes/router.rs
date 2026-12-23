use axum::{
    Router,
    http::{Extensions, HeaderMap, StatusCode, Version, header},
    middleware,
};
use tower_http::compression::{
    CompressionLayer,
    predicate::{DefaultPredicate, Predicate},
};

use super::{crypto, detach::detach, health, media, storage};
use crate::state::AppState;

pub fn router(state: AppState) -> Router {
    Router::new()
        .merge(health::router())
        .merge(media::router())
        .merge(storage::router())
        .merge(crypto::router())
        .layer(middleware::from_fn(detach))
        .layer(CompressionLayer::new().compress_when(DefaultPredicate::new().and(is_json_response)))
        .with_state(state)
}

/// Gzip only JSON. File and preview bodies are already compressed, and
/// `DefaultPredicate` still skips tiny responses, images and SSE.
fn is_json_response(
    _status: StatusCode,
    _version: Version,
    headers: &HeaderMap,
    _extensions: &Extensions,
) -> bool {
    let Some(content_type) = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
    else {
        return false;
    };

    let media_type = content_type
        .split_once(';')
        .map_or(content_type, |(media_type, _)| media_type)
        .trim();

    media_type.eq_ignore_ascii_case("application/json")
}
