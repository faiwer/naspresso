use std::time::Duration;

use oauth2::{
    AuthUrl, AuthorizationCode, ClientId, ClientSecret, CsrfToken, EndpointNotSet, EndpointSet,
    PkceCodeChallenge, PkceCodeVerifier, RedirectUrl, Scope, TokenResponse, TokenUrl,
    basic::BasicClient,
};
use reqwest::{RequestBuilder, header, redirect::Policy};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::Value;

use super::{
    OAuthIdentity, OAuthProvider, OAuthRequestError, ProviderSettings, endpoints::Endpoints,
    userinfo::parse_userinfo,
};

/// Talks to one provider on behalf of this app.
pub struct ProviderClient {
    provider: OAuthProvider,
    endpoints: Endpoints,
    client: BasicClient<EndpointSet, EndpointNotSet, EndpointNotSet, EndpointNotSet, EndpointSet>,
}

/// Where to send the browser, and what to remember until it comes back.
pub struct Authorization {
    pub url: String,
    /// Comes back in the callback's query.
    pub state: String,
    pub pkce_verifier: String,
}

impl ProviderClient {
    /// `redirect_uri` must be registered with the provider. For `endpoint_base`
    /// see [`Config::oauth_endpoint_base`](crate::config::Config).
    pub fn new(
        settings: ProviderSettings,
        endpoint_base: Option<&str>,
        redirect_uri: String,
    ) -> Result<Self, OAuthRequestError> {
        let endpoints = Endpoints::new(settings.provider, endpoint_base);
        let client = BasicClient::new(ClientId::new(settings.client_id))
            .set_client_secret(ClientSecret::new(settings.client_secret))
            .set_auth_uri(AuthUrl::new(endpoints.auth_url.clone())?)
            .set_token_uri(TokenUrl::new(endpoints.token_url.clone())?)
            .set_redirect_uri(RedirectUrl::new(redirect_uri)?);
        Ok(Self {
            provider: settings.provider,
            endpoints,
            client,
        })
    }

    pub fn authorize(&self) -> Authorization {
        let (challenge, verifier) = PkceCodeChallenge::new_random_sha256();
        let scopes = self.endpoints.scopes.iter();
        let (url, state) = self
            .client
            .authorize_url(CsrfToken::new_random)
            .add_scopes(scopes.map(|scope| Scope::new((*scope).to_owned())))
            .set_pkce_challenge(challenge)
            .url();
        Authorization {
            url: url.into(),
            state: state.into_secret(),
            pkce_verifier: verifier.into_secret(),
        }
    }

    /// Trades the callback's `code` for the identity behind it.
    pub async fn identify(
        &self,
        code: String,
        pkce_verifier: String,
    ) -> Result<OAuthIdentity, OAuthRequestError> {
        let http = reqwest::Client::builder()
            // A redirect could lead the server to an internal address.
            .redirect(Policy::none())
            .timeout(REQUEST_TIMEOUT)
            // GitHub refuses requests without one.
            .user_agent("naspresso")
            .build()?;

        let token = self
            .client
            .exchange_code(AuthorizationCode::new(code))
            .set_pkce_verifier(PkceCodeVerifier::new(pkce_verifier))
            .request_async(&http)
            .await
            .map_err(|error| OAuthRequestError::Exchange(Box::new(error)))?;
        let token = token.access_token().secret();

        let userinfo: Value =
            fetch_json(http.get(&self.endpoints.userinfo_url).bearer_auth(token)).await?;
        let mut identity =
            parse_userinfo(self.provider, &userinfo).ok_or(OAuthRequestError::NoSubject)?;
        if let Some(url) = &self.endpoints.emails_url {
            // The email is only for display, so signing in works without it.
            identity.email = fetch_github_email(http.get(url).bearer_auth(token))
                .await
                .unwrap_or_else(|error| {
                    tracing::warn!(?error, "github email not fetched");
                    None
                });
        }
        Ok(identity)
    }
}

const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

/// The primary email, if GitHub has verified it.
async fn fetch_github_email(request: RequestBuilder) -> Result<Option<String>, OAuthRequestError> {
    #[derive(Deserialize)]
    struct GithubEmail {
        email: String,
        primary: bool,
        verified: bool,
    }

    let emails: Vec<GithubEmail> = fetch_json(request).await?;
    Ok(emails
        .into_iter()
        .find(|email| email.primary && email.verified)
        .map(|email| email.email))
}

async fn fetch_json<T: DeserializeOwned>(request: RequestBuilder) -> Result<T, OAuthRequestError> {
    let response = request
        .header(header::ACCEPT, "application/json")
        .send()
        .await?;
    let status = response.status();
    if !status.is_success() {
        // The body has the provider's reason, like Microsoft's `AADSTS…` codes.
        let body = response.text().await?;
        return Err(OAuthRequestError::Refused { status, body });
    }
    Ok(response.json().await?)
}
