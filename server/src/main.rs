use std::sync::Arc;

use anyhow::Context;
use config::Config;
use preview::PreviewCache;
use state::AppState;
use tokio::{net::TcpListener, signal};

mod cancel;
mod commands;
mod config;
mod crypto;
mod error;
mod preview;
mod routes;
mod state;
mod storage;
mod telemetry;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let mut args = std::env::args().skip(1);
    if args.next().as_deref() == Some("crypto") {
        return commands::crypto(args).await;
    }

    serve().await
}

async fn serve() -> anyhow::Result<()> {
    // Before telemetry, so `RUST_LOG` from `.env` takes effect.
    let config = Config::from_env().context("loading config from environment")?;

    telemetry::init();
    media::preload_countries();

    let (host, port) = (config.host.as_str(), config.port);
    let listener = TcpListener::bind((host, port))
        .await
        .with_context(|| format!("binding to {host}:{port}"))?;

    let local_addr = listener.local_addr().context("reading local addr")?;
    tracing::info!(
        %local_addr,
        storage = %config.storage.display(),
        cache = %config.cache.display(),
        "server listening"
    );

    let state = AppState {
        previews: Arc::new(PreviewCache::new(
            config.storage.clone(),
            &config.cache,
            config.preview_quality,
            config.preview_speed,
            config.preview_workers,
        )),
        config: Arc::new(config),
    };
    axum::serve(listener, routes::router(state))
        .with_graceful_shutdown(shutdown_signal())
        .await
        .context("server error")?;

    tracing::info!("server stopped cleanly");
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        signal::ctrl_c().await.expect("install Ctrl-C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        signal::unix::signal(signal::unix::SignalKind::terminate())
            .expect("install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => tracing::info!("received Ctrl-C, shutting down"),
        _ = terminate => tracing::info!("received SIGTERM, shutting down"),
    }
}
