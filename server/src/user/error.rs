use thiserror::Error;

use super::validate::{LOGIN_MAX_LEN, LOGIN_MIN_LEN, PASSWORD_MIN_LEN};

#[derive(Debug, Error)]
pub enum UserError {
    #[error(
        "login must be {LOGIN_MIN_LEN} to {LOGIN_MAX_LEN} characters: \
         latin letters, digits, periods, hyphens or underscores"
    )]
    InvalidLogin,

    #[error(
        "name must have letters, and only digits, spaces, hyphens, periods, middle dots \
         or apostrophes besides them"
    )]
    InvalidName,

    #[error("email is not valid")]
    InvalidEmail,

    #[error("password must be at least {PASSWORD_MIN_LEN} characters")]
    ShortPassword,

    #[error("wrong password")]
    WrongPassword,

    #[error("login is already taken")]
    LoginTaken,

    #[error("name is already taken")]
    NameTaken,

    #[error("email is already taken")]
    EmailTaken,

    #[error("user not found")]
    NotFound,

    #[error("hashing password: {0}")]
    Hash(argon2::password_hash::Error),

    #[error("hashing password was interrupted")]
    Interrupted(#[from] tokio::task::JoinError),

    #[error("database error")]
    Database(#[source] sqlx::Error),
}

impl From<sqlx::Error> for UserError {
    fn from(err: sqlx::Error) -> Self {
        let constraint = err.as_database_error().and_then(|err| err.constraint());
        match constraint {
            Some("users_login_key") => UserError::LoginTaken,
            Some("users_name_key") => UserError::NameTaken,
            Some("users_email_key") => UserError::EmailTaken,
            _ => UserError::Database(err),
        }
    }
}
