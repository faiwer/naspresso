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

impl OAuthProvider {
    /// The same spelling as in JSON, in URLs and in Postgres.
    pub fn as_str(self) -> &'static str {
        match self {
            OAuthProvider::Google => "google",
            OAuthProvider::Facebook => "facebook",
            OAuthProvider::X => "x",
            OAuthProvider::Microsoft => "microsoft",
            OAuthProvider::Github => "github",
        }
    }
}
