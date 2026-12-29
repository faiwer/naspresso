use axum::{
    Router,
    routing::{delete, get},
};

use super::{callback, delete_link, list_links, list_providers, start};
use crate::state::AppState;

pub fn public_router() -> Router<AppState> {
    Router::new().route("/oauth/providers", get(list_providers::list_providers))
}

/// Needs [`load_session`](crate::routes::auth::load_session), but answers
/// anonymous requests.
pub fn session_router() -> Router<AppState> {
    Router::new()
        .route("/oauth/{provider}/start", get(start::start))
        .route("/oauth/{provider}/callback", get(callback::callback))
}

/// Needs [`require_session`](crate::routes::auth::require_session).
pub fn protected_router() -> Router<AppState> {
    Router::new()
        .route("/oauth/links", get(list_links::list_links))
        .route(
            "/oauth/links/{provider}/{provider_user_id}",
            delete(delete_link::delete_link),
        )
}
