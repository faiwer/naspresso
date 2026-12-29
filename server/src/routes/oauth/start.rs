use axum::{
    Extension,
    extract::{Path, Query, State},
    http::header,
    response::{IntoResponse, Redirect, Response},
};
use chrono::Utc;
use serde::Deserialize;

use super::{
    cookie::flow_cookie,
    provider_client::provider_client,
    return_to_app::{FlowOutcome, return_to_app, safe_return_to},
};
use crate::{
    oauth::{self, Flow, FlowIntent, OAuthProvider},
    routes::auth::Identity,
    state::AppState,
};

#[derive(Deserialize)]
pub(super) struct StartQuery {
    #[serde(default)]
    intent: Intent,
    /// App path to come back to.
    return_to: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Intent {
    #[default]
    Login,
    Link,
}

/// `GET /oauth/{provider}/start`. Sends the browser to the provider. It's a page
/// navigation, so failures go back to the app instead of answering with JSON.
pub(super) async fn start(
    State(state): State<AppState>,
    identity: Option<Extension<Identity>>,
    Path(provider): Path<OAuthProvider>,
    Query(query): Query<StartQuery>,
) -> Response {
    let return_to = safe_return_to(query.return_to.as_deref());
    let intent = match (query.intent, identity) {
        (Intent::Login, _) => FlowIntent::Login,
        (Intent::Link, Some(Extension(identity))) => FlowIntent::Link {
            user_id: identity.user_id,
        },
        (Intent::Link, None) => {
            return return_to_app(&state.config, return_to, FlowOutcome::SignedOut).into_response();
        }
    };

    match go_to_provider(&state, provider, intent, return_to).await {
        Ok(Some(response)) => return response,
        Ok(None) => tracing::warn!(?provider, "oauth not started: the provider is disabled"),
        Err(error) => tracing::error!(?provider, ?error, "oauth not started"),
    }
    return_to_app(&state.config, return_to, FlowOutcome::Failed).into_response()
}

/// `None` when the provider is disabled or was never configured.
async fn go_to_provider(
    state: &AppState,
    provider: OAuthProvider,
    intent: FlowIntent,
    return_to: &str,
) -> anyhow::Result<Option<Response>> {
    let Some(client) = provider_client(state, provider).await? else {
        return Ok(None);
    };

    let authorization = client.authorize();
    let redirect = Redirect::to(&authorization.url);
    let flow = Flow::new(
        provider,
        intent,
        authorization,
        return_to.to_owned(),
        Utc::now(),
    );
    let token = oauth::issue_flow_token(state.config.jwt_secret.as_bytes(), &flow)?;
    let cookie = flow_cookie(&state.config, &token)?;
    Ok(Some(
        ([(header::SET_COOKIE, cookie)], redirect).into_response(),
    ))
}
