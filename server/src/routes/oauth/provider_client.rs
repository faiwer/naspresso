use crate::{
    config::Config,
    oauth::{self, OAuthProvider, ProviderClient},
    state::AppState,
};

/// `None` when the provider is disabled or was never configured.
pub(super) async fn provider_client(
    state: &AppState,
    provider: OAuthProvider,
) -> anyhow::Result<Option<ProviderClient>> {
    let Some(settings) = oauth::find_enabled_provider(&state.pool, provider).await? else {
        return Ok(None);
    };
    let client = ProviderClient::new(
        settings,
        state.config.oauth_endpoint_base.as_deref(),
        callback_url(&state.config, provider),
    )?;
    Ok(Some(client))
}

/// Has to be registered with the provider exactly as it is here.
fn callback_url(config: &Config, provider: OAuthProvider) -> String {
    format!(
        "{}{}/oauth/{}/callback",
        config.public_url,
        config.api_prefix.trim_end_matches('/'),
        provider.as_str()
    )
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    #[test]
    fn a_callback_url_includes_the_api_prefix() {
        let mut config = Config::for_test(PathBuf::new(), PathBuf::new());
        assert_eq!(
            callback_url(&config, OAuthProvider::Google),
            "http://localhost:5173/api/oauth/google/callback"
        );

        config.api_prefix = "/".into();
        assert_eq!(
            callback_url(&config, OAuthProvider::X),
            "http://localhost:5173/oauth/x/callback"
        );
    }
}
