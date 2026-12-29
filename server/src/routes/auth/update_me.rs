use axum::{Extension, Json, extract::State};
use serde::Deserialize;

use super::session::Identity;
use crate::{
    error::AppError,
    state::AppState,
    user::{self, ProfileUpdate, User},
    validation::FieldErrors,
};

/// An omitted field stays as it is.
#[derive(Deserialize)]
pub(super) struct UpdateMeRequest {
    name: Option<String>,
    /// Blank removes the email.
    email: Option<String>,
}

/// `PATCH /auth/me`. Returns the updated user.
pub(super) async fn update_me(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Json(body): Json<UpdateMeRequest>,
) -> Result<Json<User>, AppError> {
    let mut errors = FieldErrors::default();
    let name = errors.check(body.name.as_deref().map(user::parse_name).transpose())?;
    let email = errors.check(body.email.as_deref().map(user::parse_email).transpose())?;
    errors.into_result()?;

    let update = ProfileUpdate { name, email };
    let user = user::update_profile(&state.pool, identity.user_id, update).await?;
    Ok(Json(user))
}
