//! `/admin/*` endpoints.

mod list_oauth_providers;
mod router;
mod save_oauth_provider;

pub use router::router;
