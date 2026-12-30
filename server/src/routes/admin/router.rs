use axum::{
    Router, middleware,
    routing::{get, patch, put},
};

use super::{
    create_user, delete_user, list_oauth_providers, list_users, save_oauth_provider, update_user,
};
use crate::{routes::auth, state::AppState, user::Permissions};

/// Needs [`load_session`](auth::load_session).
pub fn router() -> Router<AppState> {
    settings_router().merge(users_router())
}

fn settings_router() -> Router<AppState> {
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

fn users_router() -> Router<AppState> {
    Router::new()
        .route(
            "/admin/users",
            get(list_users::list_users).post(create_user::create_user),
        )
        .route(
            "/admin/users/{id}",
            patch(update_user::update_user).delete(delete_user::delete_user),
        )
        .route_layer(middleware::from_fn_with_state(
            Permissions::MANAGE_USERS,
            auth::require_permission,
        ))
}
