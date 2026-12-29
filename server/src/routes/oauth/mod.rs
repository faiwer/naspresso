//! `/oauth/*`: signing in through a provider, and a user's connected accounts.

mod callback;
mod cookie;
mod delete_link;
mod list_links;
mod list_providers;
mod provider_client;
mod return_to_app;
mod router;
mod start;

pub use router::{protected_router, public_router, session_router};
