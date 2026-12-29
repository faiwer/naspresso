use axum::{
    Router,
    http::{Extensions, HeaderMap, StatusCode, Version, header},
    middleware,
};
use tower_http::compression::{
    CompressionLayer,
    predicate::{DefaultPredicate, Predicate},
};

use super::{auth, crypto, detach::detach, health, media, storage};
use crate::state::AppState;

pub fn router(state: AppState) -> Router {
    let protected = Router::new()
        .merge(media::router())
        .merge(storage::router())
        .merge(crypto::router())
        .route_layer(middleware::from_fn(auth::require_session));
    let with_session =
        protected
            .merge(auth::session_router())
            .route_layer(middleware::from_fn_with_state(
                state.clone(),
                auth::load_session,
            ));

    Router::new()
        .merge(health::router())
        .merge(auth::public_router())
        .merge(with_session)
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

#[cfg(test)]
mod tests {
    use std::path::Path;

    use axum::{
        body::Body,
        http::{Request, Response},
    };
    use chrono::Utc;
    use tower::ServiceExt;

    use super::*;
    use crate::auth::issue_token;

    #[tokio::test]
    async fn files_need_a_session() {
        for path in [
            "/storage/ls",
            "/storage/file/a.txt",
            "/media/preview/small/a.jpg",
            "/media/peek/10/10/a.jpg",
        ] {
            let response = get(path, None).await;
            assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{path}");
        }
    }

    #[tokio::test]
    async fn a_session_opens_storage() {
        let token = issue_token(&[0; 32], 1, Utc::now()).unwrap();
        let response = get("/storage/ls", Some(&token)).await;
        assert_eq!(response.status(), StatusCode::OK);
        assert!(!response.headers().contains_key(header::SET_COOKIE));
    }

    #[tokio::test]
    async fn a_forged_session_is_refused_and_cleared() {
        let token = issue_token(&[1; 32], 1, Utc::now()).unwrap();
        let response = get("/storage/ls", Some(&token)).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
        let cookie = response.headers()[header::SET_COOKIE].to_str().unwrap();
        assert!(cookie.contains("Max-Age=0"));
    }

    #[tokio::test]
    async fn anybody_may_ask_who_they_are() {
        let response = get("/auth/me", None).await;
        assert_eq!(response.status(), StatusCode::OK);
    }

    async fn get(path: &str, token: Option<&str>) -> Response<Body> {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let cache = std::env::temp_dir().join("naspresso-router-test");
        let mut request = Request::get(path);
        if let Some(token) = token {
            request = request.header(header::COOKIE, format!("naspresso-session={token}"));
        }
        router(AppState::for_test(dir, cache))
            .oneshot(request.body(Body::empty()).unwrap())
            .await
            .unwrap()
    }
}
