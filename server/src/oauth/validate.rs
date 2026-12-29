use super::OAuthError;

pub(super) const CREDENTIAL_MAX_LEN: usize = 512;

pub fn parse_client_id(raw: &str) -> Result<String, OAuthError> {
    parse_credential(raw).ok_or(OAuthError::InvalidClientId)
}

pub fn parse_client_secret(raw: &str) -> Result<String, OAuthError> {
    parse_credential(raw).ok_or(OAuthError::InvalidClientSecret)
}

/// Trims, since credentials are pasted from the provider's console.
fn parse_credential(raw: &str) -> Option<String> {
    let value = raw.trim();
    (1..=CREDENTIAL_MAX_LEN)
        .contains(&value.chars().count())
        .then(|| value.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_credential_is_trimmed() {
        assert_eq!(parse_client_id(" id\n").unwrap(), "id");
        assert_eq!(parse_client_secret(" secret\n").unwrap(), "secret");
    }

    #[test]
    fn rejects_a_blank_or_huge_credential() {
        assert!(parse_client_id(" ").is_err());
        assert!(parse_client_secret(&"a".repeat(CREDENTIAL_MAX_LEN)).is_ok());
        assert!(parse_client_secret(&"a".repeat(CREDENTIAL_MAX_LEN + 1)).is_err());
    }
}
