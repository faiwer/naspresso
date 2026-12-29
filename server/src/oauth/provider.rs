use serde::{Deserialize, Serialize};

/// Mirrors the `oauth_provider` type in Postgres.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "lowercase")]
#[sqlx(type_name = "oauth_provider", rename_all = "lowercase")]
pub enum OAuthProvider {
    Google,
    Facebook,
    X,
    Microsoft,
    Github,
}
