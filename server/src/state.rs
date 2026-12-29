use std::sync::Arc;

use sqlx::PgPool;

use crate::{config::Config, preview::PreviewCache};

/// Shared by every handler through axum's `State` extractor. Cheap to clone.
#[derive(Clone)]
pub struct AppState {
    pub config: Arc<Config>,
    pub pool: PgPool,
    pub previews: Arc<PreviewCache>,
}

impl AppState {
    pub fn new(config: Config, pool: PgPool) -> Self {
        Self {
            previews: Arc::new(PreviewCache::new(
                config.storage.clone(),
                &config.cache,
                config.preview_quality,
                config.preview_speed,
                config.preview_workers,
            )),
            config: Arc::new(config),
            pool,
        }
    }

    /// For tests that never query the database: the pool points nowhere. Needs
    /// a Tokio runtime, even though it doesn't connect.
    #[cfg(test)]
    pub(crate) fn for_test(storage: std::path::PathBuf, cache: std::path::PathBuf) -> Self {
        let config = Config::for_test(storage, cache);
        let pool = PgPool::connect_lazy_with(config.database_url.connect_options().clone());
        Self::new(config, pool)
    }
}
