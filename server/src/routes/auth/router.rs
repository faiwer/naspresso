use axum::{
    Router,
    routing::{get, patch, post},
};

use super::{change_password, login, logout, me, update_me};
use crate::state::AppState;

/// Both write the session cookie themselves, so they must stay outside
/// [`load_session`](super::load_session), which may write it too.
pub fn public_router() -> Router<AppState> {
    Router::new()
        .route("/auth/login", post(login::login))
        .route("/auth/logout", post(logout::logout))
}

/// Needs [`load_session`](super::load_session), but answers anonymous requests.
pub fn session_router() -> Router<AppState> {
    Router::new().route("/auth/me", get(me::me))
}

/// Needs [`require_session`](super::require_session).
pub fn protected_router() -> Router<AppState> {
    Router::new()
        .route("/auth/me", patch(update_me::update_me))
        .route("/auth/me/password", post(change_password::change_password))
}
