use axum::{
    Router, middleware,
    routing::{get, put},
};

use super::{list_oauth_providers, save_oauth_provider};
use crate::{routes::auth, state::AppState, user::Permissions};

/// Needs [`load_session`](auth::load_session).
pub fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/admin/oauth-providers",
            get(list_oauth_providers::list_oauth_providers),
        )
        .route(
            "/admin/oauth-providers/{provider}",
            put(save_oauth_provider::save_oauth_provider),
        )
        .route_layer(middleware::from_fn_with_state(
            Permissions::MANAGE_SETTINGS,
            auth::require_permission,
        ))
}
