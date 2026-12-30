use axum::{
    Router,
    http::{Extensions, HeaderMap, StatusCode, Version, header},
    middleware,
};
use tower_http::compression::{
    CompressionLayer,
    predicate::{DefaultPredicate, Predicate},
};

use super::{admin, auth, crypto, detach::detach, geo, health, media, oauth, storage};
use crate::state::AppState;

pub fn router(state: AppState) -> Router {
    let protected = Router::new()
        .merge(media::router())
        .merge(storage::router())
        .merge(geo::router())
        .merge(crypto::router())
        .merge(auth::protected_router())
        .merge(oauth::protected_router())
        .merge(admin::router())
        .route_layer(middleware::from_fn(auth::require_session));
    let with_session = protected
        .merge(auth::session_router())
        .merge(oauth::session_router())
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            auth::load_session,
        ));

    Router::new()
        .merge(health::router())
        .merge(auth::public_router())
        .merge(oauth::public_router())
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
        body::{Body, to_bytes},
        http::{Request, Response},
    };
    use chrono::Utc;
    use tower::ServiceExt;

    use super::*;
    use crate::{
        auth::{Claims, issue_token},
        user::Permissions,
    };

    #[tokio::test]
    async fn files_and_settings_need_a_session() {
        for path in [
            "/storage/ls",
            "/storage/file/a.txt",
            "/media/preview/small/a.jpg",
            "/media/peek/10/10/a.jpg",
            "/admin/oauth-providers",
            "/admin/users",
            "/oauth/links",
            "/geo/clusters",
            "/geo/files",
        ] {
            let response = get(path, None).await;
            assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{path}");
        }
    }

    #[tokio::test]
    async fn a_session_opens_storage() {
        let token = token_signed_with([0; 32]);
        let response = get("/storage/ls", Some(&token)).await;
        assert_eq!(response.status(), StatusCode::OK);
        assert!(!response.headers().contains_key(header::SET_COOKIE));
    }

    #[tokio::test]
    async fn bad_map_parameters_are_client_errors() {
        let token = token_signed_with([0; 32]);
        for path in [
            "/geo/clusters",
            "/geo/clusters?z=2&min_x=0&min_y=0&max_x=0&max_y=0",
            "/geo/clusters?z=8&min_x=1&min_y=0&max_x=0&max_y=0",
            "/geo/files?z=abc&x=0&y=0",
            "/geo/files?z=8&x=-1&y=0",
            "/geo/files?z=8&x=256&y=0",
            "/geo/files?z=8&x=0&y=0&limit=0",
            "/geo/files?z=8&x=0&y=0&limit=101",
            "/geo/files?z=8&x=0&y=0&limit=-1",
            "/geo/files?z=8&x=0&y=0&cursor=a",
        ] {
            let response = get(path, Some(&token)).await;
            assert_eq!(response.status(), StatusCode::BAD_REQUEST, "{path}");
            let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
            let body = std::str::from_utf8(&body).unwrap();
            assert!(body.contains(r#""code":"BadRequest""#), "{path}: {body}");
        }
    }

    #[tokio::test]
    async fn settings_need_a_permission() {
        let token = token_signed_with([0; 32]);
        let response = get("/admin/oauth-providers", Some(&token)).await;
        assert_eq!(response.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn each_admin_permission_opens_only_its_own_section() {
        let users = token_with(Permissions::SIGN_IN | Permissions::MANAGE_USERS);
        let response = get("/admin/oauth-providers", Some(&users)).await;
        assert_eq!(response.status(), StatusCode::FORBIDDEN);

        let settings = token_with(Permissions::SIGN_IN | Permissions::MANAGE_SETTINGS);
        let response = get("/admin/users", Some(&settings)).await;
        assert_eq!(response.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn admins_cannot_lock_themselves_out() {
        let token = token_with(Permissions::all());
        for permissions in [
            Permissions::SIGN_IN | Permissions::MANAGE_SETTINGS,
            Permissions::MANAGE_USERS | Permissions::MANAGE_SETTINGS,
        ] {
            let body = format!(r#"{{"permissions":{}}}"#, permissions.bits());
            let request = Request::patch("/admin/users/1")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body))
                .unwrap();
            let response = send(request, Some(&token)).await;
            assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        }

        let request = Request::delete("/admin/users/1")
            .body(Body::empty())
            .unwrap();
        let response = send(request, Some(&token)).await;
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn a_forged_session_is_refused_and_cleared() {
        let token = token_signed_with([1; 32]);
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

    #[tokio::test]
    async fn only_a_signed_in_user_edits_their_profile() {
        let response = send(patch_me(r#"{"name":"Bob"}"#), None).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn only_a_signed_in_user_changes_their_password() {
        let request = Request::post("/auth/me/password")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(r#"{"current_password":"a","password":"b"}"#))
            .unwrap();
        let response = send(request, None).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn every_invalid_profile_field_is_reported() {
        let token = token_signed_with([0; 32]);
        let request = patch_me(r#"{"name":"bob_smith","email":"bob"}"#);
        let response = send(request, Some(&token)).await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);

        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let body = std::str::from_utf8(&body).unwrap();
        assert!(body.contains(r#""code":"Validation""#), "{body}");
        assert!(
            body.contains(r#""email":{"code":"InvalidEmail","message":"email is not valid"}"#),
            "{body}"
        );
        assert!(
            body.contains(r#""name":{"code":"InvalidName","message":"name must"#),
            "{body}"
        );
    }

    /// For a user who may only sign in.
    fn token_signed_with(secret: [u8; 32]) -> String {
        let claims = Claims::new(1, "Bob".into(), Permissions::SIGN_IN, Utc::now());
        issue_token(&secret, &claims).unwrap()
    }

    fn token_with(permissions: Permissions) -> String {
        let claims = Claims::new(1, "Bob".into(), permissions, Utc::now());
        issue_token(&[0; 32], &claims).unwrap()
    }

    fn patch_me(body: &'static str) -> Request<Body> {
        Request::patch("/auth/me")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body))
            .unwrap()
    }

    async fn get(path: &str, token: Option<&str>) -> Response<Body> {
        send(Request::get(path).body(Body::empty()).unwrap(), token).await
    }

    async fn send(mut request: Request<Body>, token: Option<&str>) -> Response<Body> {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let cache = std::env::temp_dir().join("naspresso-router-test");
        if let Some(token) = token {
            let cookie = format!("naspresso-session={token}").parse().unwrap();
            request.headers_mut().insert(header::COOKIE, cookie);
        }
        router(AppState::for_test(dir, cache))
            .oneshot(request)
            .await
            .unwrap()
    }
}
