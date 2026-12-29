use argon2::{Argon2, password_hash::PasswordHasher};

use super::UserError;

/// Hash with Argon2id and a random salt. The result is a self-describing
/// `$argon2id$…` string for `users.password_hash`.
pub(super) fn hash_password(password: &str) -> Result<String, UserError> {
    let hash = Argon2::default()
        .hash_password(password.as_bytes())
        .map_err(UserError::Hash)?;
    Ok(hash.to_string())
}

#[cfg(test)]
mod tests {
    use argon2::password_hash::PasswordVerifier;

    use super::*;

    #[test]
    fn a_hash_verifies_only_its_own_password() {
        let hash = hash_password("correct horse battery").unwrap();
        assert!(hash.starts_with("$argon2id$"));

        let verify =
            |password: &str| Argon2::default().verify_password(password.as_bytes(), hash.as_str());
        assert!(verify("correct horse battery").is_ok());
        assert!(verify("wrong horse battery").is_err());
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
