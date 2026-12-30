//! `/admin/*` endpoints.

mod create_user;
mod delete_user;
mod list_oauth_providers;
mod list_users;
mod parse_permissions;
mod router;
mod save_oauth_provider;
mod update_user;

pub use router::router;
