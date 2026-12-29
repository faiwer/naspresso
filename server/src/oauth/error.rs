use thiserror::Error;

use super::validate::CREDENTIAL_MAX_LEN;

#[derive(Debug, Error)]
pub enum OAuthError {
    #[error("client ID must be 1 to {CREDENTIAL_MAX_LEN} characters")]
    InvalidClientId,

    #[error("client secret must be 1 to {CREDENTIAL_MAX_LEN} characters")]
    InvalidClientSecret,
}
