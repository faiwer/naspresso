use axum::{
    Extension,
    extract::{Path, Query, State},
    http::{HeaderMap, HeaderValue, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use super::{
    cookie::{cleared_flow_cookie, flow_token},
    provider_client::provider_client,
    return_to_app::{FlowOutcome, return_to_app},
};
use crate::{
    auth::{self, AuthError},
    error::AppError,
    oauth::{self, Flow, FlowIntent, OAuthIdentity, OAuthProvider},
    routes::auth::{Identity, session_cookie},
    state::AppState,
    user,
};

#[derive(Deserialize)]
pub(super) struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
    /// Set instead of `code`, like `access_denied` when the user declines.
    error: Option<String>,
}

/// `GET /oauth/{provider}/callback`. The provider sends the browser here. Signs
/// the user in or connects the account, then goes back to the app.
pub(super) async fn callback(
    State(state): State<AppState>,
    identity: Option<Extension<Identity>>,
    Path(provider): Path<OAuthProvider>,
    headers: HeaderMap,
    Query(query): Query<CallbackQuery>,
) -> Result<Response, AppError> {
    let secret = state.config.jwt_secret.as_bytes();
    let flow = flow_token(&headers).and_then(|token| oauth::read_flow_token(secret, token).ok());
    let return_to = flow
        .as_ref()
        .map_or_else(|| "/".to_owned(), |flow| flow.return_to.clone());

    let session_user_id = identity.map(|Extension(identity)| identity.user_id);
    let finished = finish(&state, session_user_id, provider, flow, query).await;
    let Finished { outcome, session } = match finished {
        Ok(finished) => finished,
        Err(error) => {
            tracing::error!(?provider, ?error, "oauth callback failed");
            FlowOutcome::Failed.into()
        }
    };
    tracing::info!(?provider, ?outcome, "oauth flow finished");

    let mut response = return_to_app(&state.config, &return_to, outcome).into_response();
    let cookies = response.headers_mut();
    // A flow works only once.
    cookies.append(header::SET_COOKIE, cleared_flow_cookie(&state.config)?);
    if let Some(session) = session {
        cookies.append(header::SET_COOKIE, session);
    }
    Ok(response)
}

struct Finished {
    outcome: FlowOutcome,
    /// Session cookie of the user who has just signed in.
    session: Option<HeaderValue>,
}

impl From<FlowOutcome> for Finished {
    fn from(outcome: FlowOutcome) -> Self {
        Self {
            outcome,
            session: None,
        }
    }
}

async fn finish(
    state: &AppState,
    session_user_id: Option<i32>,
    provider: OAuthProvider,
    flow: Option<Flow>,
    query: CallbackQuery,
) -> anyhow::Result<Finished> {
    let Some(flow) = flow.filter(|flow| flow.provider == provider) else {
        return Ok(FlowOutcome::BadState.into());
    };
    if query.error.is_some() {
        return Ok(FlowOutcome::Denied.into());
    }
    let Some(code) = query
        .code
        .filter(|_| query.state.as_ref() == Some(&flow.state))
    else {
        return Ok(FlowOutcome::BadState.into());
    };

    // The user may have signed out, or somebody else signed in, since the start.
    if let FlowIntent::Link { user_id } = flow.intent
        && session_user_id != Some(user_id)
    {
        return Ok(FlowOutcome::SignedOut.into());
    }

    // It may have been disabled since the start.
    let Some(client) = provider_client(state, provider).await? else {
        return Ok(FlowOutcome::Failed.into());
    };
    let identity = client.identify(code, flow.pkce_verifier).await?;

    match flow.intent {
        FlowIntent::Login => sign_in(state, provider, &identity).await,
        FlowIntent::Link { user_id } => {
            let is_saved = oauth::save_link(&state.pool, user_id, provider, &identity).await?;
            let outcome = if is_saved {
                FlowOutcome::Linked
            } else {
                FlowOutcome::LinkTaken
            };
            Ok(outcome.into())
        }
    }
}

/// Only an already connected account signs in. Matching by email would let
/// anybody who controls that address at the provider in.
async fn sign_in(
    state: &AppState,
    provider: OAuthProvider,
    identity: &OAuthIdentity,
) -> anyhow::Result<Finished> {
    let user_id = oauth::find_linked_user_id(&state.pool, provider, &identity.subject).await?;
    let Some(user_id) = user_id else {
        return Ok(FlowOutcome::NotLinked.into());
    };
    // Removing a user removes their links too.
    let Some(user) = user::find_user(&state.pool, user_id).await? else {
        return Ok(FlowOutcome::NotLinked.into());
    };

    let secret = state.config.jwt_secret.as_bytes();
    let signed_in = match auth::start_session(&state.pool, secret, user).await {
        Ok(signed_in) => signed_in,
        Err(AuthError::AccountDisabled) => return Ok(FlowOutcome::Banned.into()),
        Err(error) => return Err(error.into()),
    };
    Ok(Finished {
        outcome: FlowOutcome::LoggedIn,
        session: Some(session_cookie(&state.config, &signed_in.token)?),
    })
}
