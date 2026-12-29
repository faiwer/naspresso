use chrono::{Duration, Utc};
use sqlx::PgPool;

use super::{
    AuthError,
    token::{Claims, issue_token, read_token},
};
use crate::user::{self, Permissions};

/// A token older than this is checked against the database and replaced, so a
/// removed or disabled user keeps access for at most this long.
const RENEW_AFTER: Duration = Duration::minutes(15);

pub enum Session {
    /// The token is good as is.
    Active(Claims),
    /// The token is good, and `token` should replace it.
    Renewed { claims: Claims, token: String },
    /// The token is invalid, or its user may no longer sign in.
    Ended,
}

pub async fn resume_session(pool: &PgPool, secret: &[u8; 32], token: &str) -> Session {
    let Ok(claims) = read_token(secret, token) else {
        return Session::Ended;
    };

    if Utc::now().timestamp() - claims.iat < RENEW_AFTER.num_seconds() {
        return Session::Active(claims);
    }

    let user_id = claims.sub;
    match renew(pool, secret, user_id).await {
        Ok(Some((claims, token))) => Session::Renewed { claims, token },
        Ok(None) => {
            tracing::info!(user_id, "session ended: the user is removed or disabled");
            Session::Ended
        }
        // A database outage shouldn't sign everybody out.
        Err(error) => {
            tracing::warn!(user_id, ?error, "session not renewed");
            Session::Active(claims)
        }
    }
}

/// `None` when the user may no longer sign in.
async fn renew(
    pool: &PgPool,
    secret: &[u8; 32],
    user_id: i32,
) -> Result<Option<(Claims, String)>, AuthError> {
    let user = user::find_user(pool, user_id).await?;
    let Some(user) = user.filter(|user| user.has_permission(Permissions::SIGN_IN)) else {
        return Ok(None);
    };

    let permissions = user.permissions();
    let claims = Claims::new(user.id, user.name, permissions, Utc::now());
    let token = issue_token(secret, &claims)?;
    Ok(Some((claims, token)))
}
