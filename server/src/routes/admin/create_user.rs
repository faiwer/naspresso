use axum::{Json, extract::State};
use serde::Deserialize;

use super::parse_permissions::parse_permissions;
use crate::{
    error::AppError,
    state::AppState,
    user::{self, NewUser, UserRecord},
    validation::FieldErrors,
};

#[derive(Deserialize)]
pub(super) struct CreateUserRequest {
    login: String,
    name: String,
    /// Blank means none.
    email: String,
    password: String,
    /// Raw bits of [`Permissions`](user::Permissions).
    permissions: i32,
}

/// `POST /admin/users`. Returns the new user.
pub(super) async fn create_user(
    State(state): State<AppState>,
    Json(body): Json<CreateUserRequest>,
) -> Result<Json<UserRecord>, AppError> {
    let permissions = parse_permissions(body.permissions)?;

    // `create_user` stops at the first invalid field, and the form shows all.
    let mut errors = FieldErrors::default();
    errors.check(user::parse_login(&body.login).map(Some))?;
    errors.check(user::parse_name(&body.name).map(Some))?;
    errors.check(user::parse_email(&body.email))?;
    errors.check(user::check_password(&body.password).map(Some))?;
    errors.into_result()?;

    let new_user = NewUser {
        login: &body.login,
        name: &body.name,
        email: &body.email,
        password: &body.password,
        permissions,
    };
    Ok(Json(user::create_user(&state.pool, new_user).await?))
}
