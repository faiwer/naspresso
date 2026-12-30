use chrono::{
    DateTime, Utc,
    serde::{ts_milliseconds, ts_milliseconds_option},
};
use serde::Serialize;
use sqlx::{FromRow, PgPool};

use super::{
    Permissions, UserError,
    password::{hash_password, verify_password},
    validate::{check_password, parse_email, parse_login, parse_name},
};
use crate::db::Update;

#[derive(Serialize, FromRow)]
pub struct User {
    pub id: i32,
    pub login: String,
    pub name: String,
    pub email: Option<String>,
    /// Raw bits of [`Permissions`].
    permissions: i32,
}

impl User {
    pub fn permissions(&self) -> Permissions {
        Permissions::from_bits_retain(self.permissions)
    }

    pub fn has_permission(&self, permission: Permissions) -> bool {
        self.permissions().contains(permission)
    }
}

/// What an admin sees of a user.
#[derive(Serialize, FromRow)]
pub struct UserRecord {
    #[serde(flatten)]
    #[sqlx(flatten)]
    pub user: User,
    #[serde(with = "ts_milliseconds")]
    created_at: DateTime<Utc>,
    /// `None` when the user has never signed in.
    #[serde(with = "ts_milliseconds_option")]
    last_login_at: Option<DateTime<Utc>>,
}

/// The columns of [`UserRecord`].
const RECORD_COLUMNS: &str = "id, login, name, email, permissions, created_at, last_login_at";

#[derive(FromRow)]
pub struct Credentials {
    #[sqlx(flatten)]
    pub user: User,
    pub password_hash: String,
}

/// Raw input for [`create_user`], which validates it.
pub struct NewUser<'a> {
    pub login: &'a str,
    pub name: &'a str,
    /// Blank means none.
    pub email: &'a str,
    pub password: &'a str,
    pub permissions: Permissions,
}

/// Input for [`update_profile`], already parsed. `None` keeps the current value.
pub struct ProfileUpdate {
    pub name: Option<String>,
    /// `Some(None)` removes the email.
    pub email: Option<Option<String>>,
}

/// Input for [`update_user`], already parsed. `None` keeps the current value.
pub struct UserUpdate {
    pub login: Option<String>,
    pub name: Option<String>,
    /// `Some(None)` removes the email.
    pub email: Option<Option<String>>,
    pub permissions: Option<Permissions>,
    pub password: Option<String>,
}

pub async fn create_user(pool: &PgPool, user: NewUser<'_>) -> Result<UserRecord, UserError> {
    let login = parse_login(user.login)?;
    let name = parse_name(user.name)?;
    let email = parse_email(user.email)?;
    let password_hash = hash_new_password(user.password.to_owned()).await?;

    let sql = format!(
        "INSERT INTO users (login, name, email, password_hash, permissions) \
         VALUES ($1, $2, $3, $4, $5) \
         RETURNING {RECORD_COLUMNS}"
    );
    let record = sqlx::query_as(&sql)
        .bind(login)
        .bind(name)
        .bind(email)
        .bind(password_hash)
        .bind(user.permissions.bits())
        .fetch_one(pool)
        .await?;
    Ok(record)
}

/// Admins first, then the newest.
pub async fn list_users(pool: &PgPool) -> Result<Vec<UserRecord>, sqlx::Error> {
    // An admin has any permission besides signing in.
    let sql = format!(
        "SELECT {RECORD_COLUMNS} FROM users \
         ORDER BY (permissions & ~$1) <> 0 DESC, created_at DESC, id DESC"
    );
    sqlx::query_as(&sql)
        .bind(Permissions::SIGN_IN.bits())
        .fetch_all(pool)
        .await
}

/// Returns the updated user.
///
/// # Panics
///
/// When every field of the update is `None`.
pub async fn update_user(
    pool: &PgPool,
    user_id: i32,
    UserUpdate {
        login,
        name,
        email,
        permissions,
        password,
    }: UserUpdate,
) -> Result<UserRecord, UserError> {
    let mut query = Update::new("users");
    if let Some(login) = login {
        query.set("login", login);
    }
    if let Some(name) = name {
        query.set("name", name);
    }
    if let Some(email) = email {
        query.set("email", email);
    }
    if let Some(permissions) = permissions {
        query.set("permissions", permissions.bits());
    }
    if let Some(password) = password {
        query.set("password_hash", hash_new_password(password).await?);
    }
    query
        .and_where("id = $", (user_id,))
        .returning(RECORD_COLUMNS);
    query.fetch_optional(pool).await?.ok_or(UserError::NotFound)
}

/// Removes the connected accounts too.
pub async fn delete_user(pool: &PgPool, user_id: i32) -> Result<(), UserError> {
    let result = sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(user_id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(UserError::NotFound);
    }
    Ok(())
}

/// Ignores the case of `login`.
pub async fn find_id_by_login(pool: &PgPool, login: &str) -> Result<i32, UserError> {
    sqlx::query_scalar("SELECT id FROM users WHERE LOWER(login) = LOWER($1)")
        .bind(login)
        .fetch_optional(pool)
        .await?
        .ok_or(UserError::NotFound)
}

pub async fn find_user(pool: &PgPool, user_id: i32) -> Result<Option<User>, sqlx::Error> {
    sqlx::query_as("SELECT id, login, name, email, permissions FROM users WHERE id = $1")
        .bind(user_id)
        .fetch_optional(pool)
        .await
}

/// `identifier` is a login or an email, in any case. At most one user matches,
/// since a login can't contain `@`.
pub async fn find_credentials(
    pool: &PgPool,
    identifier: &str,
) -> Result<Option<Credentials>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, login, name, email, permissions, password_hash \
         FROM users \
         WHERE LOWER(login) = LOWER($1) OR email = LOWER($1)",
    )
    .bind(identifier)
    .fetch_optional(pool)
    .await
}

/// Returns the updated user.
pub async fn update_profile(
    pool: &PgPool,
    user_id: i32,
    ProfileUpdate { name, email }: ProfileUpdate,
) -> Result<User, UserError> {
    if name.is_none() && email.is_none() {
        return find_user(pool, user_id).await?.ok_or(UserError::NotFound);
    }

    let mut query = Update::new("users");
    if let Some(name) = name {
        query.set("name", name);
    }
    if let Some(email) = email {
        query.set("email", email);
    }
    query
        .and_where("id = $", (user_id,))
        .returning("id, login, name, email, permissions");
    query.fetch_optional(pool).await?.ok_or(UserError::NotFound)
}

pub async fn record_sign_in(pool: &PgPool, user_id: i32) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE users SET last_login_at = now() WHERE id = $1")
        .bind(user_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Fails with [`UserError::WrongPassword`] unless `password` is the user's.
pub async fn check_current_password(
    pool: &PgPool,
    user_id: i32,
    password: String,
) -> Result<(), UserError> {
    let hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = $1")
        .bind(user_id)
        .fetch_optional(pool)
        .await?
        .ok_or(UserError::NotFound)?;

    // Argon2id is slow by design. Keep it off the runtime thread.
    let is_verified = tokio::task::spawn_blocking(move || verify_password(&password, Some(&hash)))
        .await?
        .map_err(UserError::Hash)?;
    if !is_verified {
        return Err(UserError::WrongPassword);
    }

    Ok(())
}

/// Checks the password too.
async fn hash_new_password(password: String) -> Result<String, UserError> {
    check_password(&password)?;
    // Argon2id is slow by design. Keep it off the runtime thread.
    tokio::task::spawn_blocking(move || hash_password(&password)).await?
}

pub async fn set_password(pool: &PgPool, user_id: i32, password: String) -> Result<(), UserError> {
    let hash = hash_new_password(password).await?;

    let result = sqlx::query("UPDATE users SET password_hash = $1 WHERE id = $2")
        .bind(hash)
        .bind(user_id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(UserError::NotFound);
    }
    Ok(())
}
