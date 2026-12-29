use sqlx::PgPool;

use super::prompt::prompt_new_password;
use crate::user;

pub(super) async fn set_password(pool: &PgPool, login: &str) -> anyhow::Result<()> {
    // Before the prompts, so a mistyped login fails right away.
    let user_id = user::find_id_by_login(pool, login).await?;
    let password = prompt_new_password()?;
    user::set_password(pool, user_id, &password).await?;

    println!("Password changed");
    Ok(())
}
