use std::time::Duration;

use anyhow::Context;
use sqlx::{PgPool, postgres::PgPoolOptions};

use crate::config::Config;

/// Connect to Postgres and apply the pending migrations.
pub async fn connect(config: &Config) -> anyhow::Result<PgPool> {
    let pool = PgPoolOptions::new()
        .max_connections(config.database_max_connections.get())
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(config.database_url.connect_options().clone())
        .await
        .context("connecting to Postgres (DATABASE_URL)")?;
    tracing::info!("postgres pool ready");

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .context("running migrations")?;
    tracing::info!("migrations applied");

    Ok(pool)
}
