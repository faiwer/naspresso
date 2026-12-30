use axum::{Json, extract::State};

use crate::{
    error::AppError,
    state::AppState,
    user::{self, UserRecord},
};

/// `GET /admin/users`. All of them, since a NAS has few.
pub(super) async fn list_users(
    State(state): State<AppState>,
) -> Result<Json<Vec<UserRecord>>, AppError> {
    Ok(Json(user::list_users(&state.pool).await?))
}
