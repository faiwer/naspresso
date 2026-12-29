use serde::Serialize;
use sqlx::{FromRow, PgPool};

use super::{OAuthIdentity, OAuthProvider};

/// A provider account connected to a user.
#[derive(Serialize, FromRow)]
pub struct OAuthLink {
    pub provider: OAuthProvider,
    pub provider_user_id: String,
    pub email: Option<String>,
    pub display_name: Option<String>,
}

pub async fn list_links(pool: &PgPool, user_id: i32) -> Result<Vec<OAuthLink>, sqlx::Error> {
    sqlx::query_as(
        "SELECT provider, provider_user_id, email, display_name \
         FROM user_oauth_links \
         WHERE user_id = $1 \
         ORDER BY provider, created_at",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
}

/// The user the provider's account is connected to.
pub async fn find_linked_user_id(
    pool: &PgPool,
    provider: OAuthProvider,
    subject: &str,
) -> Result<Option<i32>, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT user_id FROM user_oauth_links WHERE provider = $1 AND provider_user_id = $2",
    )
    .bind(provider)
    .bind(subject)
    .fetch_optional(pool)
    .await
}

/// Connects the account, or refreshes its email and name if it's already
/// connected. `false` when it belongs to another user; nothing changes then.
pub async fn save_link(
    pool: &PgPool,
    user_id: i32,
    provider: OAuthProvider,
    identity: &OAuthIdentity,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "INSERT INTO user_oauth_links (user_id, provider, provider_user_id, email, display_name) \
         VALUES ($1, $2, $3, $4, $5) \
         ON CONFLICT (provider, provider_user_id) DO UPDATE SET \
         email = EXCLUDED.email, \
         display_name = EXCLUDED.display_name \
         WHERE user_oauth_links.user_id = EXCLUDED.user_id",
    )
    .bind(user_id)
    .bind(provider)
    .bind(&identity.subject)
    .bind(&identity.email)
    .bind(&identity.display_name)
    .execute(pool)
    .await?;
    Ok(result.rows_affected() > 0)
}

/// Does nothing when the user has no such link.
pub async fn delete_link(
    pool: &PgPool,
    user_id: i32,
    provider: OAuthProvider,
    subject: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "DELETE FROM user_oauth_links \
         WHERE user_id = $1 AND provider = $2 AND provider_user_id = $3",
    )
    .bind(user_id)
    .bind(provider)
    .bind(subject)
    .execute(pool)
    .await?;
    Ok(())
}
