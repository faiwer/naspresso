use chrono::{DateTime, Duration, Utc};
use jsonwebtoken::{
    Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode, errors::Error,
};
use serde::{Deserialize, Serialize};

use crate::user::Permissions;

/// How long an unused session lasts. Using it starts the term over.
pub const SESSION_LIFETIME: Duration = Duration::days(180);

/// `name` and `p` are as fresh as the token: up to 15 minutes old in use.
#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    /// `users.id`.
    pub sub: i32,
    pub name: String,
    /// Raw bits of [`Permissions`].
    p: i32,
    /// Unix seconds, like `exp`.
    pub(super) iat: i64,
    exp: i64,
}

impl Claims {
    pub fn new(user_id: i32, name: String, permissions: Permissions, now: DateTime<Utc>) -> Self {
        Self {
            sub: user_id,
            name,
            p: permissions.bits(),
            iat: now.timestamp(),
            exp: (now + SESSION_LIFETIME).timestamp(),
        }
    }

    pub fn permissions(&self) -> Permissions {
        Permissions::from_bits_retain(self.p)
    }
}

/// A signed session token.
pub fn issue_token(secret: &[u8; 32], claims: &Claims) -> Result<String, Error> {
    encode(
        &Header::new(Algorithm::HS256),
        claims,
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
    fn round_trips_the_claims() {
        let now = Utc::now();
        let permissions = Permissions::SIGN_IN | Permissions::MANAGE_SETTINGS;
        let claims = Claims::new(42, "Bob".into(), permissions, now);
        let token = issue_token(&SECRET, &claims).unwrap();

        let claims = read_token(&SECRET, &token).unwrap();
        assert_eq!(claims.sub, 42);
        assert_eq!(claims.name, "Bob");
        assert!(claims.permissions() == permissions);
        assert_eq!(claims.iat, now.timestamp());
    }

    #[test]
    fn rejects_an_expired_token_and_the_wrong_secret() {
        let long_ago = Utc::now() - SESSION_LIFETIME - Duration::days(1);
        let expired = issue_token(&SECRET, &claims_at(long_ago)).unwrap();
        assert!(read_token(&SECRET, &expired).is_err());

        let token = issue_token(&SECRET, &claims_at(Utc::now())).unwrap();
        assert!(read_token(&[8; 32], &token).is_err());
    }

    fn claims_at(now: DateTime<Utc>) -> Claims {
        Claims::new(42, "Bob".into(), Permissions::SIGN_IN, now)
    }
}
