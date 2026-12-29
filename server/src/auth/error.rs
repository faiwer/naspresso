use thiserror::Error;

#[derive(Debug, Error)]
pub enum AuthError {
    /// Doesn't say which one is wrong, so logins can't be probed.
    #[error("wrong login or password")]
    WrongCredentials,

    #[error("this account is disabled")]
    AccountDisabled,

    #[error("verifying password: {0}")]
    Hash(argon2::password_hash::Error),

    #[error("password verification was interrupted")]
    Interrupted(#[from] tokio::task::JoinError),

    #[error("signing a session token")]
    Token(#[from] jsonwebtoken::errors::Error),

    #[error("database error")]
    Database(#[from] sqlx::Error),
}
