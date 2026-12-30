use crate::{
    error::{AppError, ClientErrorCode},
    user::Permissions,
};

/// Refuses bits that don't belong to any of [`Permissions`].
pub(super) fn parse_permissions(bits: i32) -> Result<Permissions, AppError> {
    Permissions::from_bits(bits).ok_or_else(|| {
        AppError::bad_request(ClientErrorCode::BadRequest, "unknown permission bits")
    })
}
