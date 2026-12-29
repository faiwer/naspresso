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

/// Returns the id of the new user.
pub async fn create_user(pool: &PgPool, user: NewUser<'_>) -> Result<i32, UserError> {
    let login = parse_login(user.login)?;
    let name = parse_name(user.name)?;
    let email = parse_email(user.email)?;
    check_password(user.password)?;

    let id = sqlx::query_scalar(
        "INSERT INTO users (login, name, email, password_hash, permissions) \
         VALUES ($1, $2, $3, $4, $5) \
         RETURNING id",
    )
    .bind(login)
    .bind(name)
    .bind(email)
    .bind(hash_password(user.password)?)
    .bind(user.permissions.bits())
    .fetch_one(pool)
    .await?;
    Ok(id)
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

pub async fn set_password(pool: &PgPool, user_id: i32, password: String) -> Result<(), UserError> {
    check_password(&password)?;
    let hash = tokio::task::spawn_blocking(move || hash_password(&password)).await??;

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
