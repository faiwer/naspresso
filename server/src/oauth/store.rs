use serde::Serialize;
use sqlx::{FromRow, PgPool};

use super::OAuthProvider;

/// No `Debug`, so the secret can't end up in a log.
#[derive(Serialize, FromRow)]
pub struct ProviderSettings {
    pub provider: OAuthProvider,
    pub client_id: String,
    pub client_secret: String,
    pub enabled: bool,
}

/// Providers that were never configured are left out.
pub async fn list_provider_settings(pool: &PgPool) -> Result<Vec<ProviderSettings>, sqlx::Error> {
    sqlx::query_as(
        "SELECT provider, client_id, client_secret, enabled \
         FROM oauth_provider_settings \
         ORDER BY provider",
    )
    .fetch_all(pool)
    .await
}

/// Creates or replaces the settings of one provider.
pub async fn save_provider_settings(
    pool: &PgPool,
    settings: &ProviderSettings,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO oauth_provider_settings (provider, client_id, client_secret, enabled) \
         VALUES ($1, $2, $3, $4) \
         ON CONFLICT (provider) DO UPDATE SET \
         client_id = EXCLUDED.client_id, \
         client_secret = EXCLUDED.client_secret, \
         enabled = EXCLUDED.enabled",
    )
    .bind(settings.provider)
    .bind(&settings.client_id)
    .bind(&settings.client_secret)
    .bind(settings.enabled)
    .execute(pool)
    .await?;
    Ok(())
}
