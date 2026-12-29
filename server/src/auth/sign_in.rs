use chrono::Utc;
use sqlx::PgPool;

use super::{
    AuthError,
    token::{Claims, issue_token},
};
use crate::user::{self, Permissions, User};

pub struct SignedIn {
    pub user: User,
    /// Session token.
    pub token: String,
}

/// `identifier` is a login or an email, in any case.
pub async fn sign_in(
    pool: &PgPool,
    secret: &[u8; 32],
    identifier: &str,
    password: String,
) -> Result<SignedIn, AuthError> {
    let (user, hash) = user::find_credentials(pool, identifier.trim())
        .await?
        .map(|found| (found.user, found.password_hash))
        .unzip();

    // Argon2id is slow by design. Keep it off the runtime thread.
    let is_verified =
        tokio::task::spawn_blocking(move || user::verify_password(&password, hash.as_deref()))
            .await?
            .map_err(AuthError::Hash)?;
    let Some(user) = user.filter(|_| is_verified) else {
        return Err(AuthError::WrongCredentials);
    };

    // Only after the password check, so it tells a stranger nothing.
    start_session(pool, secret, user).await
}

/// For a `user` who has already proven who they are. Refuses a disabled one.
pub async fn start_session(
    pool: &PgPool,
    secret: &[u8; 32],
    user: User,
) -> Result<SignedIn, AuthError> {
    if !user.has_permission(Permissions::SIGN_IN) {
        return Err(AuthError::AccountDisabled);
    }

    let claims = Claims::new(user.id, user.name.clone(), user.permissions(), Utc::now());
    let token = issue_token(secret, &claims)?;
    if let Err(error) = user::record_sign_in(pool, user.id).await {
        tracing::warn!(user_id = user.id, %error, "last_login_at not updated");
    }
    Ok(SignedIn { user, token })
}
