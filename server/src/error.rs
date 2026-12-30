use axum::{
    Json,
    extract::rejection::QueryRejection,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use crypto::{ContentError, PasswordError};
use media::preview::PreviewError;
use serde::Serialize;
use thiserror::Error;

use crate::{
    auth::AuthError, cancel::Cancelled, crypto::CryptoError, geo::GeoError, oauth::OAuthError,
    preview::PreviewCacheError, storage::StorageError, user::UserError, validation::FieldErrors,
};

/// Code sent to the client. The variant name is the wire value (`"WrongPassword"`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum ClientErrorCode {
    NoEncryptedFile,
    WrongPassword,
    InvalidPath,
    NotADirectory,
    NotAFile,
    NotEncryptedDirectory,
    InvalidPassword,
    InvalidContent,
    InvalidSize,
    CannotDecrypt,
    BadRequest,
    Validation,
    InvalidLogin,
    LoginTaken,
    InvalidName,
    NameTaken,
    InvalidEmail,
    EmailTaken,
    ShortPassword,
    SelfLockout,
    InvalidClientId,
    InvalidClientSecret,
    Unauthorized,
    Forbidden,
    WrongCredentials,
    AccountDisabled,
    NotFound,
    RangeNotSupported,
    UnsupportedMediaType,
    NotImplemented,
    Cancelled,
    Internal,
}

/// `{ code, message, fields? }` body. `message` is the sentence a client shows
/// when it has no copy for `code`.
#[derive(Debug, Serialize)]
pub struct ClientError {
    pub code: ClientErrorCode,
    pub message: String,
    /// Only for [`ClientErrorCode::Validation`].
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fields: Option<FieldErrors>,
}

impl ClientError {
    pub(crate) fn new(code: ClientErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            fields: None,
        }
    }
}

/// Top-level error type for handlers. Responds with a [`ClientError`].
#[derive(Debug, Error)]
pub enum AppError {
    #[error("{message}")]
    BadRequest {
        code: ClientErrorCode,
        message: String,
    },

    #[error("some fields are not valid")]
    Validation(FieldErrors),

    /// Nobody is signed in.
    #[error("sign in first")]
    Unauthorized,

    /// The user lacks a permission.
    #[error("you are not allowed to do this")]
    Forbidden,

    #[error("wrong login or password")]
    WrongCredentials,

    #[error("this account is disabled")]
    AccountDisabled,

    #[error("not found")]
    NotFound,

    #[error("range requests are not supported")]
    RangeNotSupported,

    #[error("{0}")]
    UnsupportedMediaType(String),

    #[error("{0}")]
    NotImplemented(String),

    /// The client went away; nobody reads the response.
    #[error("cancelled")]
    Cancelled,

    #[error(transparent)]
    Internal(#[from] anyhow::Error),
}

impl AppError {
    /// A 400 whose `code` is finer than [`ClientErrorCode::BadRequest`] when
    /// the cause has its own variant.
    pub(crate) fn bad_request(code: ClientErrorCode, message: impl Into<String>) -> Self {
        Self::BadRequest {
            code,
            message: message.into(),
        }
    }

    fn status(&self) -> StatusCode {
        match self {
            AppError::BadRequest { .. } => StatusCode::BAD_REQUEST,
            AppError::Validation(_) => StatusCode::UNPROCESSABLE_ENTITY,
            AppError::Unauthorized | AppError::WrongCredentials => StatusCode::UNAUTHORIZED,
            AppError::Forbidden | AppError::AccountDisabled => StatusCode::FORBIDDEN,
            AppError::NotFound => StatusCode::NOT_FOUND,
            AppError::RangeNotSupported => StatusCode::RANGE_NOT_SATISFIABLE,
            AppError::UnsupportedMediaType(_) => StatusCode::UNSUPPORTED_MEDIA_TYPE,
            AppError::NotImplemented(_) => StatusCode::NOT_IMPLEMENTED,
            // nginx's "client closed request".
            AppError::Cancelled => StatusCode::from_u16(499).expect("499 is a valid status"),
            AppError::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    fn code(&self) -> ClientErrorCode {
        match self {
            AppError::BadRequest { code, .. } => *code,
            AppError::Validation(_) => ClientErrorCode::Validation,
            AppError::Unauthorized => ClientErrorCode::Unauthorized,
            AppError::Forbidden => ClientErrorCode::Forbidden,
            AppError::WrongCredentials => ClientErrorCode::WrongCredentials,
            AppError::AccountDisabled => ClientErrorCode::AccountDisabled,
            AppError::NotFound => ClientErrorCode::NotFound,
            AppError::RangeNotSupported => ClientErrorCode::RangeNotSupported,
            AppError::UnsupportedMediaType(_) => ClientErrorCode::UnsupportedMediaType,
            AppError::NotImplemented(_) => ClientErrorCode::NotImplemented,
            AppError::Cancelled => ClientErrorCode::Cancelled,
            AppError::Internal(_) => ClientErrorCode::Internal,
        }
    }

    fn into_client_error(self) -> ClientError {
        let code = self.code();
        let message = match self {
            AppError::Internal(_) => "internal server error".to_owned(),
            _ => self.to_string(),
        };
        let fields = match self {
            AppError::Validation(fields) => Some(fields),
            _ => None,
        };
        ClientError {
            code,
            message,
            fields,
        }
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        AppError::Internal(err.into())
    }
}

impl From<QueryRejection> for AppError {
    fn from(err: QueryRejection) -> Self {
        AppError::bad_request(ClientErrorCode::BadRequest, err.body_text())
    }
}

impl From<GeoError> for AppError {
    fn from(err: GeoError) -> Self {
        AppError::bad_request(ClientErrorCode::BadRequest, err.to_string())
    }
}

impl From<AuthError> for AppError {
    fn from(err: AuthError) -> Self {
        match err {
            AuthError::WrongCredentials => AppError::WrongCredentials,
            AuthError::AccountDisabled => AppError::AccountDisabled,
            AuthError::Hash(_)
            | AuthError::Interrupted(_)
            | AuthError::Token(_)
            | AuthError::Database(_) => AppError::Internal(err.into()),
        }
    }
}

impl From<UserError> for AppError {
    fn from(err: UserError) -> Self {
        let (field, code) = match err {
            UserError::InvalidLogin => ("login", ClientErrorCode::InvalidLogin),
            UserError::LoginTaken => ("login", ClientErrorCode::LoginTaken),
            UserError::InvalidName => ("name", ClientErrorCode::InvalidName),
            UserError::NameTaken => ("name", ClientErrorCode::NameTaken),
            UserError::InvalidEmail => ("email", ClientErrorCode::InvalidEmail),
            UserError::EmailTaken => ("email", ClientErrorCode::EmailTaken),
            UserError::ShortPassword => ("password", ClientErrorCode::ShortPassword),
            UserError::WrongPassword => ("current_password", ClientErrorCode::WrongPassword),
            UserError::NotFound => return AppError::NotFound,
            UserError::Hash(_) | UserError::Interrupted(_) | UserError::Database(_) => {
                return AppError::Internal(err.into());
            }
        };
        let error = ClientError::new(code, err.to_string());
        AppError::Validation(FieldErrors::single(field, error))
    }
}

impl From<OAuthError> for AppError {
    fn from(err: OAuthError) -> Self {
        let (field, code) = match err {
            OAuthError::InvalidClientId => ("client_id", ClientErrorCode::InvalidClientId),
            OAuthError::InvalidClientSecret => {
                ("client_secret", ClientErrorCode::InvalidClientSecret)
            }
        };
        let error = ClientError::new(code, err.to_string());
        AppError::Validation(FieldErrors::single(field, error))
    }
}

impl From<PasswordError> for AppError {
    fn from(err: PasswordError) -> Self {
        match err {
            PasswordError::Length | PasswordError::Symbol => {
                AppError::bad_request(ClientErrorCode::InvalidPassword, err.to_string())
            }
            PasswordError::Derive => AppError::Internal(err.into()),
        }
    }
}

impl From<CryptoError> for AppError {
    fn from(err: CryptoError) -> Self {
        match err {
            CryptoError::NotEncryptedDirectory => {
                AppError::bad_request(ClientErrorCode::NotEncryptedDirectory, err.to_string())
            }
            CryptoError::Storage(err) => err.into(),
            CryptoError::Seal => AppError::Internal(err.into()),
            CryptoError::Content(error) => match error {
                ContentError::Io(err) => AppError::Internal(err.into()),
                ContentError::Authentication => {
                    AppError::Internal(anyhow::anyhow!("encrypted content failed authentication"))
                }
                other => AppError::bad_request(ClientErrorCode::InvalidContent, other.to_string()),
            },
        }
    }
}

impl From<StorageError> for AppError {
    fn from(err: StorageError) -> Self {
        match err {
            StorageError::InvalidPath(_) => {
                AppError::bad_request(ClientErrorCode::InvalidPath, err.to_string())
            }
            StorageError::NotADirectory => {
                AppError::bad_request(ClientErrorCode::NotADirectory, err.to_string())
            }
            StorageError::NotAFile => {
                AppError::bad_request(ClientErrorCode::NotAFile, err.to_string())
            }
            StorageError::NotFound => AppError::NotFound,
            StorageError::Io(e) => AppError::Internal(e.into()),
        }
    }
}

impl From<PreviewError> for AppError {
    fn from(err: PreviewError) -> Self {
        match err {
            PreviewError::InvalidSize(_) | PreviewError::ZeroSide => {
                AppError::bad_request(ClientErrorCode::InvalidSize, err.to_string())
            }
            PreviewError::UnsupportedFormat(_)
            | PreviewError::Decode(_)
            | PreviewError::Animated => AppError::UnsupportedMediaType(err.to_string()),
            PreviewError::HdrUnsupported => AppError::NotImplemented(err.to_string()),
            PreviewError::Encode(_) => AppError::Internal(anyhow::anyhow!(err)),
            PreviewError::Io(e) => AppError::Internal(e.into()),
        }
    }
}

impl From<PreviewCacheError> for AppError {
    fn from(err: PreviewCacheError) -> Self {
        match err {
            PreviewCacheError::Preview(e) => e.into(),
            PreviewCacheError::Cancelled(Cancelled) => AppError::Cancelled,
            PreviewCacheError::Decrypt => {
                AppError::bad_request(ClientErrorCode::CannotDecrypt, err.to_string())
            }
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        // The body stays generic for internal errors so implementation details don't leak.
        if let AppError::Internal(ref err) = self {
            // `:#` adds the causes.
            tracing::error!(error = format!("{err:#}"), "internal server error");
        }

        let status = self.status();
        (status, Json(self.into_client_error())).into_response()
    }
}
