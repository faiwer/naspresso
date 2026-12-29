use sqlx::PgPool;

use super::{
    Permissions, UserError,
    password::hash_password,
    validate::{check_password, parse_email, parse_login, parse_name},
};

/// Raw input for [`create_user`], which validates it.
pub struct NewUser<'a> {
    pub login: &'a str,
    pub name: &'a str,
    /// Blank means none.
    pub email: &'a str,
    pub password: &'a str,
    pub permissions: Permissions,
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

pub async fn set_password(pool: &PgPool, user_id: i32, password: &str) -> Result<(), UserError> {
    check_password(password)?;

    let result = sqlx::query("UPDATE users SET password_hash = $1 WHERE id = $2")
        .bind(hash_password(password)?)
        .bind(user_id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(UserError::NotFound);
    }
    Ok(())
}
