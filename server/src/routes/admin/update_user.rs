use axum::{
    Extension, Json,
    extract::{Path, State},
    http::header,
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use super::parse_permissions::parse_permissions;
use crate::{
    error::{AppError, ClientError, ClientErrorCode},
    routes::auth::{Identity, renewed_session_cookie},
    state::AppState,
    user::{self, Permissions, UserUpdate},
    validation::FieldErrors,
};

/// An omitted field stays as it is. At least one is needed.
#[derive(Default, PartialEq, Deserialize)]
pub(super) struct UpdateUserRequest {
    login: Option<String>,
    name: Option<String>,
    /// Blank removes the email.
    email: Option<String>,
    password: Option<String>,
    /// Raw bits of [`Permissions`].
    permissions: Option<i32>,
}

/// `PATCH /admin/users/{id}`. Returns the updated user, and a new session cookie
/// when admins edit themselves, since the current one is outdated.
pub(super) async fn update_user(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Path(user_id): Path<i32>,
    Json(body): Json<UpdateUserRequest>,
) -> Result<Response, AppError> {
    if body == UpdateUserRequest::default() {
        return Err(AppError::bad_request(
            ClientErrorCode::BadRequest,
            "nothing to update",
        ));
    }

    let is_self = user_id == identity.user_id;
    let permissions = body.permissions.map(parse_permissions).transpose()?;
    if is_self && permissions.is_some_and(|permissions| !permissions.contains(REQUIRED_OF_SELF)) {
        let error = ClientError::new(
            ClientErrorCode::SelfLockout,
            "you can't take away your own access",
        );
        return Err(AppError::Validation(FieldErrors::single(
            "permissions",
            error,
        )));
    }

    let mut errors = FieldErrors::default();
    let login = errors.check(body.login.as_deref().map(user::parse_login).transpose())?;
    let name = errors.check(body.name.as_deref().map(user::parse_name).transpose())?;
    let email = errors.check(body.email.as_deref().map(user::parse_email).transpose())?;
    let password = body.password;
    errors.check(password.as_deref().map(user::check_password).transpose())?;
    errors.into_result()?;

    let update = UserUpdate {
        login,
        name,
        email,
        permissions,
        password,
    };
    let updated = user::update_user(&state.pool, user_id, update).await?;
    if !is_self {
        return Ok(Json(updated).into_response());
    }

    let cookie = renewed_session_cookie(&state.config, &updated.user)?;
    Ok(([(header::SET_COOKIE, cookie)], Json(updated)).into_response())
}

/// Without these, nobody might be left to give them back.
const REQUIRED_OF_SELF: Permissions = Permissions::SIGN_IN.union(Permissions::MANAGE_USERS);
