use chrono::{DateTime, Duration, Utc};
use jsonwebtoken::{
    Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode, errors::Error,
};
use serde::{Deserialize, Serialize};

use super::{Authorization, OAuthProvider};

/// How long the user has to finish on the provider's page.
pub const FLOW_LIFETIME: Duration = Duration::minutes(20);

/// What the callback needs to finish a flow. It travels in a signed cookie, so
/// the server stores nothing.
#[derive(Debug, Serialize, Deserialize)]
pub struct Flow {
    pub provider: OAuthProvider,
    pub intent: FlowIntent,
    /// Must match the `state` in the callback's query.
    pub state: String,
    pub pkce_verifier: String,
    /// App path to come back to.
    pub return_to: String,
    /// Unix seconds.
    exp: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FlowIntent {
    Login,
    /// Connect the provider's account to this user.
    Link {
        user_id: i32,
    },
}

impl Flow {
    pub fn new(
        provider: OAuthProvider,
        intent: FlowIntent,
        authorization: Authorization,
        return_to: String,
        now: DateTime<Utc>,
    ) -> Self {
        Self {
            provider,
            intent,
            state: authorization.state,
            pkce_verifier: authorization.pkce_verifier,
            return_to,
            exp: (now + FLOW_LIFETIME).timestamp(),
        }
    }
}

pub fn issue_flow_token(secret: &[u8; 32], flow: &Flow) -> Result<String, Error> {
    encode(
        &Header::new(Algorithm::HS256),
        flow,
        &EncodingKey::from_secret(secret),
    )
}

/// Checks the signature and the expiry.
pub fn read_flow_token(secret: &[u8; 32], token: &str) -> Result<Flow, Error> {
    let validation = Validation::new(Algorithm::HS256);
    decode(token, &DecodingKey::from_secret(secret), &validation).map(|data| data.claims)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: [u8; 32] = [7; 32];

    #[test]
    fn round_trips_a_flow() {
        let intent = FlowIntent::Link { user_id: 42 };
        let token = issue_flow_token(&SECRET, &flow_at(intent, Utc::now())).unwrap();

        let flow = read_flow_token(&SECRET, &token).unwrap();
        assert_eq!(flow.provider, OAuthProvider::Google);
        assert_eq!(flow.intent, intent);
        assert_eq!(flow.state, "state");
        assert_eq!(flow.pkce_verifier, "verifier");
        assert_eq!(flow.return_to, "/storage");
    }

    #[test]
    fn rejects_an_expired_flow_and_the_wrong_secret() {
        let long_ago = Utc::now() - FLOW_LIFETIME - Duration::minutes(5);
        let expired = issue_flow_token(&SECRET, &flow_at(FlowIntent::Login, long_ago)).unwrap();
        assert!(read_flow_token(&SECRET, &expired).is_err());

        let token = issue_flow_token(&SECRET, &flow_at(FlowIntent::Login, Utc::now())).unwrap();
        assert!(read_flow_token(&[8; 32], &token).is_err());
    }

    fn flow_at(intent: FlowIntent, now: DateTime<Utc>) -> Flow {
        let authorization = Authorization {
            url: String::new(),
            state: "state".into(),
            pkce_verifier: "verifier".into(),
        };
        let return_to = "/storage".into();
        Flow::new(OAuthProvider::Google, intent, authorization, return_to, now)
    }
}
