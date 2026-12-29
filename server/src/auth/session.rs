use chrono::{Duration, Utc};
use sqlx::PgPool;

use super::{
    AuthError,
    token::{issue_token, read_token},
};
use crate::user::{self, Permissions};

/// A token older than this is checked against the database and replaced, so a
/// removed or disabled user keeps access for at most this long.
const RENEW_AFTER: Duration = Duration::minutes(15);

pub enum Session {
    /// The token is good as is.
    Active { user_id: i32 },
    /// The token is good, and `token` should replace it.
    Renewed { user_id: i32, token: String },
    /// The token is invalid, or its user may no longer sign in.
    Ended,
}

pub async fn resume_session(pool: &PgPool, secret: &[u8; 32], token: &str) -> Session {
    let Ok(claims) = read_token(secret, token) else {
        return Session::Ended;
    };

    let user_id = claims.sub;
    if Utc::now().timestamp() - claims.iat < RENEW_AFTER.num_seconds() {
        return Session::Active { user_id };
    }

    match renew(pool, secret, user_id).await {
        Ok(Some(token)) => Session::Renewed { user_id, token },
        Ok(None) => {
            tracing::info!(user_id, "session ended: the user is removed or disabled");
            Session::Ended
        }
        // A database outage shouldn't sign everybody out.
        Err(error) => {
            tracing::warn!(user_id, ?error, "session not renewed");
            Session::Active { user_id }
        }
    }
}

/// `None` when the user may no longer sign in.
async fn renew(
    pool: &PgPool,
    secret: &[u8; 32],
    user_id: i32,
) -> Result<Option<String>, AuthError> {
    let user = user::find_user(pool, user_id).await?;
    if !user.is_some_and(|user| user.has_permission(Permissions::SIGN_IN)) {
        return Ok(None);
    }
    Ok(Some(issue_token(secret, user_id, Utc::now())?))
}
