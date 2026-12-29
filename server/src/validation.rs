use std::collections::BTreeMap;

use serde::Serialize;

use crate::error::{AppError, ClientError};

/// Request field → what is wrong with it. Clients show each error next to its
/// form field.
#[derive(Debug, Default, Serialize)]
#[serde(transparent)]
pub struct FieldErrors(BTreeMap<&'static str, ClientError>);

impl FieldErrors {
    pub fn single(field: &'static str, error: ClientError) -> Self {
        Self(BTreeMap::from([(field, error)]))
    }

    /// Unwraps `result`. An [`AppError::Validation`] is recorded and becomes
    /// `None`, any other error is returned right away.
    pub fn check<T, E: Into<AppError>>(
        &mut self,
        result: Result<Option<T>, E>,
    ) -> Result<Option<T>, AppError> {
        match result.map_err(Into::into) {
            Err(AppError::Validation(errors)) => {
                self.0.extend(errors.0);
                Ok(None)
            }
            other => other,
        }
    }

    /// Fails if any error was recorded.
    pub fn into_result(self) -> Result<(), AppError> {
        if self.0.is_empty() {
            Ok(())
        } else {
            Err(AppError::Validation(self))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{error::ClientErrorCode, user::UserError};

    #[test]
    fn collects_an_error_per_field() {
        let mut errors = FieldErrors::default();
        let login = errors.check(Ok::<_, UserError>(Some(1))).unwrap();
        let name = errors.check::<(), _>(Err(UserError::InvalidName)).unwrap();
        let email = errors.check::<(), _>(Err(UserError::EmailTaken)).unwrap();
        assert_eq!((login, name, email), (Some(1), None, None));

        let codes: Vec<_> = errors
            .0
            .iter()
            .map(|(name, err)| (*name, err.code))
            .collect();
        assert_eq!(
            codes,
            [
                ("email", ClientErrorCode::EmailTaken),
                ("name", ClientErrorCode::InvalidName),
            ]
        );
        assert!(errors.into_result().is_err());
    }

    #[test]
    fn returns_other_errors_right_away() {
        let mut errors = FieldErrors::default();
        let result = errors.check::<(), _>(Err(UserError::NotFound));
        assert!(matches!(result, Err(AppError::NotFound)));
        assert!(errors.into_result().is_ok());
    }
}
