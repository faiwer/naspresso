use std::sync::LazyLock;

use argon2::{
    Argon2,
    password_hash::{Error, PasswordHasher, PasswordVerifier},
};

use super::UserError;

/// Hash with Argon2id and a random salt. The result is a self-describing
/// `$argon2id$…` string for `users.password_hash`.
pub(super) fn hash_password(password: &str) -> Result<String, UserError> {
    let hash = Argon2::default()
        .hash_password(password.as_bytes())
        .map_err(UserError::Hash)?;
    Ok(hash.to_string())
}

/// Without a `hash` the answer is always `false`, but takes as long, so the
/// response time doesn't reveal whether an account exists.
pub fn verify_password(password: &str, hash: Option<&str>) -> Result<bool, Error> {
    static DECOY: LazyLock<Result<String, Error>> = LazyLock::new(|| {
        Argon2::default()
            .hash_password(b"decoy")
            .map(|hash| hash.to_string())
    });

    let checked_hash = match hash {
        Some(hash) => hash,
        None => DECOY.as_deref().map_err(|error| *error)?,
    };
    match Argon2::default().verify_password(password.as_bytes(), checked_hash) {
        Ok(()) => Ok(hash.is_some()),
        Err(Error::PasswordInvalid) => Ok(false),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_hash_verifies_only_its_own_password() {
        let hash = hash_password("correct horse battery").unwrap();
        assert!(hash.starts_with("$argon2id$"));

        assert!(verify_password("correct horse battery", Some(&hash)).unwrap());
        assert!(!verify_password("wrong horse battery", Some(&hash)).unwrap());
    }

    #[test]
    fn nothing_verifies_without_a_hash() {
        assert!(!verify_password("decoy", None).unwrap());
    }

    #[test]
    fn a_malformed_hash_is_an_error() {
        assert!(verify_password("correct horse battery", Some("garbage")).is_err());
    }

    #[test]
    fn equal_passwords_get_different_hashes() {
        let password = "correct horse battery";
        assert_ne!(
            hash_password(password).unwrap(),
            hash_password(password).unwrap()
        );
    }
}
