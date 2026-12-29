use thiserror::Error;

use super::validate::CREDENTIAL_MAX_LEN;

#[derive(Debug, Error)]
pub enum OAuthError {
    #[error("client ID must be 1 to {CREDENTIAL_MAX_LEN} characters")]
    InvalidClientId,

    #[error("client secret must be 1 to {CREDENTIAL_MAX_LEN} characters")]
    InvalidClientSecret,
}

/// Why a provider couldn't tell who signed in.
#[derive(Debug, Error)]
pub enum OAuthRequestError {
    #[error("invalid URL")]
    Url(#[from] oauth2::url::ParseError),

    #[error("exchanging the code for a token")]
    Exchange(#[source] Box<dyn std::error::Error + Send + Sync>),

    #[error("request failed")]
    Http(#[from] reqwest::Error),

    #[error("provider answered {status}: {body}")]
    Refused {
        status: reqwest::StatusCode,
        body: String,
    },

    #[error("provider sent no account id")]
    NoSubject,
}
