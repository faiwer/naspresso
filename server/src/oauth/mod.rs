//! OAuth providers and their credentials. Knows nothing about HTTP.

mod error;
mod provider;
mod store;
mod validate;

pub use error::OAuthError;
pub use provider::OAuthProvider;
pub use store::{ProviderSettings, list_provider_settings, save_provider_settings};
pub use validate::{parse_client_id, parse_client_secret};
