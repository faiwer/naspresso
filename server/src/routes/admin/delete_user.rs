use axum::{
    Extension,
    extract::{Path, State},
    http::StatusCode,
};

use crate::{
    error::{AppError, ClientErrorCode},
    routes::auth::Identity,
    state::AppState,
    user,
};

/// `DELETE /admin/users/{id}`. Admins can't delete themselves.
pub(super) async fn delete_user(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Path(user_id): Path<i32>,
) -> Result<StatusCode, AppError> {
    if user_id == identity.user_id {
        return Err(AppError::bad_request(
            ClientErrorCode::SelfLockout,
            "you can't delete your own account",
        ));
    }

    user::delete_user(&state.pool, user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
