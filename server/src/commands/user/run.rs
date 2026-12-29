use anyhow::{Context, bail};
use sqlx::PgPool;

use super::{create_admin::create_admin, set_password::set_password};
use crate::{config::Config, db};

const USAGE: &str = "usage: user create-admin\n       user set-password <login>";

pub async fn run(args: impl Iterator<Item = String>) -> anyhow::Result<()> {
    let args: Vec<String> = args.collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args.as_slice() {
        ["create-admin"] => create_admin(&connect().await?).await,
        ["set-password", login] => set_password(&connect().await?, login).await,
        _ => bail!("{USAGE}"),
    }
}

async fn connect() -> anyhow::Result<PgPool> {
    let config = Config::from_env().context("loading config from environment")?;
    db::connect(&config).await
}
