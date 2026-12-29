use std::io::{self, Write};

use anyhow::{Context, bail};

use crate::user::{self, UserError};

/// Ask until `parse` accepts the answer.
pub(super) fn prompt<T>(
    label: &str,
    parse: impl Fn(&str) -> Result<T, UserError>,
) -> anyhow::Result<T> {
    loop {
        print!("{label}");
        io::stdout().flush()?;

        let mut line = String::new();
        if io::stdin().read_line(&mut line).context("reading input")? == 0 {
            bail!("input ended");
        }

        match parse(&line) {
            Ok(value) => return Ok(value),
            Err(error) => eprintln!("{error}"),
        }
    }
}

/// Ask for a password twice, without echoing it, until it's valid and both match.
pub(super) fn prompt_new_password() -> anyhow::Result<String> {
    loop {
        let password = rpassword::prompt_password("Password: ").context("reading password")?;
        if let Err(error) = user::check_password(&password) {
            eprintln!("{error}");
            continue;
        }

        let repeated =
            rpassword::prompt_password("Repeat password: ").context("reading password")?;
        if password == repeated {
            return Ok(password);
        }
        eprintln!("passwords don't match");
    }
}
