use super::UserError;

pub(super) const LOGIN_MIN_LEN: usize = 3;
pub(super) const LOGIN_MAX_LEN: usize = 32;
pub(super) const PASSWORD_MIN_LEN: usize = 12;

/// Trim and check a login. `@` is excluded so it can't look like an email.
pub fn parse_login(raw: &str) -> Result<String, UserError> {
    let login = raw.trim();
    let is_valid = (LOGIN_MIN_LEN..=LOGIN_MAX_LEN).contains(&login.len())
        && login
            .chars()
            .all(|char| char.is_ascii_alphanumeric() || matches!(char, '.' | '-' | '_'));
    if !is_valid {
        return Err(UserError::InvalidLogin);
    }
    Ok(login.to_owned())
}

/// Trim and check a display name: letters and digits of any script, plus the
/// punctuation found in real names. At least one letter is required.
pub fn parse_name(raw: &str) -> Result<String, UserError> {
    let name = raw.trim();
    let is_valid = name.chars().any(char::is_alphabetic)
        && name.chars().all(|char| {
            char.is_alphanumeric() || matches!(char, ' ' | '-' | '.' | '·' | '\'' | '’')
        });
    if !is_valid {
        return Err(UserError::InvalidName);
    }
    Ok(name.to_owned())
}

/// Trim, lowercase and check an email. Blank is `None`.
pub fn parse_email(raw: &str) -> Result<Option<String>, UserError> {
    let email = raw.trim().to_ascii_lowercase();
    if email.is_empty() {
        return Ok(None);
    }

    let is_valid = email.chars().all(|char| char.is_ascii_graphic())
        && email.split_once('@').is_some_and(|(local, domain)| {
            !local.is_empty()
                && !domain.contains('@')
                && domain.contains('.')
                && domain.split('.').all(|label| !label.is_empty())
        });
    if !is_valid {
        return Err(UserError::InvalidEmail);
    }
    Ok(Some(email))
}

pub fn check_password(password: &str) -> Result<(), UserError> {
    if password.chars().count() < PASSWORD_MIN_LEN {
        return Err(UserError::ShortPassword);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_login_is_trimmed_and_keeps_its_case() {
        assert_eq!(parse_login(" Bob.the-1_st\n").unwrap(), "Bob.the-1_st");
    }

    #[test]
    fn rejects_a_login_of_a_wrong_length_or_alphabet() {
        assert!(parse_login("ab").is_err());
        assert!(parse_login(&"a".repeat(33)).is_err());
        assert!(parse_login("bob@home").is_err());
        assert!(parse_login("bob smith").is_err());
        assert!(parse_login("боб").is_err());
    }

    #[test]
    fn a_name_takes_any_script_and_common_punctuation() {
        assert_eq!(parse_name(" Боб Smith ").unwrap(), "Боб Smith");
        for name in [
            "Anne-Marie",
            "O'Brien",
            "O’Brien",
            "J. R. Müller",
            "李小龙",
            "迈克尔·乔丹",
            "Bob2",
        ] {
            assert!(parse_name(name).is_ok(), "{name}");
        }
    }

    #[test]
    fn rejects_a_name_with_other_symbols_or_no_letters() {
        for name in [
            "  ",
            "-.'",
            "123",
            "bob_smith",
            "bob@home",
            "Bob\tSmith",
            "Bob 😀",
        ] {
            assert!(parse_name(name).is_err(), "{name}");
        }
    }

    #[test]
    fn an_email_is_optional_and_lowercased() {
        assert_eq!(parse_email(" \n").unwrap(), None);
        assert_eq!(
            parse_email("Bob@Example.com\n").unwrap().as_deref(),
            Some("bob@example.com")
        );
    }

    #[test]
    fn rejects_a_malformed_email() {
        for email in [
            "bob",
            "@example.com",
            "bob@home",
            "bob@a..b",
            "a@b@c.d",
            "b b@c.d",
        ] {
            assert!(parse_email(email).is_err(), "{email}");
        }
    }

    #[test]
    fn a_password_is_measured_in_characters() {
        assert!(check_password("correct horse battery staple").is_ok());
        assert!(check_password("password1").is_err());
        assert!(check_password("пароль").is_err());
    }
}
