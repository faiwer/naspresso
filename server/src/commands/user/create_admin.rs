use sqlx::PgPool;

use super::prompt::{prompt, prompt_new_password};
use crate::user::{self, NewUser, Permissions};

pub(super) async fn create_admin(pool: &PgPool) -> anyhow::Result<()> {
    let login = prompt("Login: ", user::parse_login)?;
    // A login may have underscores or no letters at all, unlike a name.
    let default_name = user::parse_name(&login).ok();
    let name_label = match &default_name {
        Some(default) => format!("Name [{default}]: "),
        None => "Name: ".to_owned(),
    };
    let name = prompt(&name_label, |raw| match &default_name {
        Some(default) if raw.trim().is_empty() => Ok(default.clone()),
        _ => user::parse_name(raw),
    })?;
    let email = prompt("Email (optional): ", user::parse_email)?;
    let password = prompt_new_password()?;

    let created = user::create_user(
        pool,
        NewUser {
            login: &login,
            name: &name,
            email: email.as_deref().unwrap_or_default(),
            password: &password,
            permissions: Permissions::all(),
        },
    )
    .await?;

    println!("Created admin \"{login}\" (id {})", created.user.id);
    Ok(())
}
