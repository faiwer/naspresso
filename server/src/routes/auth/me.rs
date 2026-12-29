use axum::{Extension, Json, extract::State};

use super::session::Identity;
use crate::{
    error::AppError,
    state::AppState,
    user::{self, User},
};

/// `GET /auth/me`. The signed-in user, or `null` for an anonymous request.
pub(super) async fn me(
    State(state): State<AppState>,
    identity: Option<Extension<Identity>>,
) -> Result<Json<Option<User>>, AppError> {
    let Some(Extension(identity)) = identity else {
        return Ok(Json(None));
    };
    Ok(Json(user::find_user(&state.pool, identity.user_id).await?))
}
