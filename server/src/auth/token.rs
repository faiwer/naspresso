use chrono::{DateTime, Duration, Utc};
use jsonwebtoken::{
    Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode, errors::Error,
};
use serde::{Deserialize, Serialize};

/// How long an unused session lasts. Using it starts the term over.
pub const SESSION_LIFETIME: Duration = Duration::days(180);

#[derive(Debug, Serialize, Deserialize)]
pub(super) struct Claims {
    /// `users.id`.
    pub(super) sub: i32,
    /// Unix seconds, like `exp`.
    pub(super) iat: i64,
    exp: i64,
}

/// A signed session token for `user_id`.
pub(crate) fn issue_token(
    secret: &[u8; 32],
    user_id: i32,
    now: DateTime<Utc>,
) -> Result<String, Error> {
    let claims = Claims {
        sub: user_id,
        iat: now.timestamp(),
        exp: (now + SESSION_LIFETIME).timestamp(),
    };
    encode(
        &Header::new(Algorithm::HS256),
        &claims,
        &EncodingKey::from_secret(secret),
    )
}

/// Checks the signature and the expiry, not whether the user still exists.
pub(super) fn read_token(secret: &[u8; 32], token: &str) -> Result<Claims, Error> {
    let validation = Validation::new(Algorithm::HS256);
    decode(token, &DecodingKey::from_secret(secret), &validation).map(|data| data.claims)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: [u8; 32] = [7; 32];

    #[test]
    fn round_trips_a_user_id() {
        let now = Utc::now();
        let token = issue_token(&SECRET, 42, now).unwrap();
        let claims = read_token(&SECRET, &token).unwrap();
        assert_eq!(claims.sub, 42);
        assert_eq!(claims.iat, now.timestamp());
    }

    #[test]
    fn rejects_an_expired_token_and_the_wrong_secret() {
        let long_ago = Utc::now() - SESSION_LIFETIME - Duration::days(1);
        let expired = issue_token(&SECRET, 42, long_ago).unwrap();
        assert!(read_token(&SECRET, &expired).is_err());

        let token = issue_token(&SECRET, 42, Utc::now()).unwrap();
        assert!(read_token(&[8; 32], &token).is_err());
    }
}
