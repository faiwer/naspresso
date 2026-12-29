//! OAuth providers, their credentials, and users' connected accounts. Knows
//! nothing about our own HTTP API.

mod client;
mod endpoints;
mod error;
mod flow;
mod links;
mod provider;
mod store;
mod userinfo;
mod validate;

pub use client::{Authorization, ProviderClient};
pub use error::{OAuthError, OAuthRequestError};
pub use flow::{FLOW_LIFETIME, Flow, FlowIntent, issue_flow_token, read_flow_token};
pub use links::{OAuthLink, delete_link, find_linked_user_id, list_links, save_link};
pub use provider::OAuthProvider;
pub use store::{
    ProviderSettings, find_enabled_provider, list_enabled_providers, list_provider_settings,
    save_provider_settings,
};
pub use userinfo::OAuthIdentity;
pub use validate::{parse_client_id, parse_client_secret};
