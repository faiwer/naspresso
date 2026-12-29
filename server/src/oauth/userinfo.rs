use serde_json::Value;

use super::OAuthProvider;

/// Who the provider says signed in.
#[derive(Debug, PartialEq, Eq)]
pub struct OAuthIdentity {
    /// The provider's stable id of the account.
    pub subject: String,
    /// Only a verified one.
    pub email: Option<String>,
    pub display_name: Option<String>,
}

/// `None` without a stable id. GitHub's email isn't here, because this response
/// doesn't say whether it's verified.
pub(super) fn parse_userinfo(provider: OAuthProvider, body: &Value) -> Option<OAuthIdentity> {
    // X nests everything under `data`.
    let root = match provider {
        OAuthProvider::X => body.get("data")?,
        _ => body,
    };

    let subject = match provider {
        OAuthProvider::Google | OAuthProvider::Microsoft => text(root, "sub"),
        OAuthProvider::Facebook | OAuthProvider::X => text(root, "id"),
        OAuthProvider::Github => match root.get("id")?.as_i64() {
            Some(id) => Some(id.to_string()),
            None => text(root, "id"),
        },
    }?;

    let display_name = text(root, "name").or_else(|| match provider {
        OAuthProvider::Github => text(root, "login"),
        OAuthProvider::X => text(root, "username"),
        OAuthProvider::Microsoft => microsoft_full_name(root),
        OAuthProvider::Google | OAuthProvider::Facebook => None,
    });

    let email = match provider {
        OAuthProvider::Google | OAuthProvider::Microsoft => {
            let is_verified = root.get("email_verified").and_then(Value::as_bool) == Some(true);
            text(root, "email").filter(|_| is_verified)
        }
        // Facebook returns only confirmed emails.
        OAuthProvider::Facebook => text(root, "email"),
        OAuthProvider::X | OAuthProvider::Github => None,
    };

    Some(OAuthIdentity {
        subject,
        email,
        display_name,
    })
}

/// Microsoft spells the keys without the standard underscores.
fn microsoft_full_name(root: &Value) -> Option<String> {
    let given = text(root, "given_name").or_else(|| text(root, "givenname"));
    let family = text(root, "family_name").or_else(|| text(root, "familyname"));
    match (given, family) {
        (Some(given), Some(family)) => Some(format!("{given} {family}")),
        (given, family) => given.or(family),
    }
}

/// A trimmed string, `None` when blank.
fn text(value: &Value, key: &str) -> Option<String> {
    let text = value.get(key)?.as_str()?.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_every_provider() {
        let google = json!({ "sub": "1", "name": "Bob", "email": "b@c.d", "email_verified": true });
        assert_identity(OAuthProvider::Google, google, "1", Some("b@c.d"), "Bob");

        let facebook = json!({ "id": "2", "name": "Bob", "email": "b@c.d" });
        assert_identity(OAuthProvider::Facebook, facebook, "2", Some("b@c.d"), "Bob");

        let x = json!({ "data": { "id": "3", "username": "bob" } });
        assert_identity(OAuthProvider::X, x, "3", None, "bob");

        let microsoft = json!({ "sub": "4", "givenname": "Bob", "familyname": "Lee" });
        assert_identity(OAuthProvider::Microsoft, microsoft, "4", None, "Bob Lee");

        let github = json!({ "id": 5, "login": "bob", "email": "b@c.d" });
        assert_identity(OAuthProvider::Github, github, "5", None, "bob");
    }

    #[test]
    fn drops_an_unverified_email() {
        let body = json!({ "sub": "1", "email": "b@c.d", "email_verified": false });
        let identity = parse_userinfo(OAuthProvider::Google, &body).unwrap();
        assert_eq!(identity.email, None);
    }

    #[test]
    fn needs_a_stable_id() {
        let body = json!({ "sub": " ", "name": "Bob" });
        assert_eq!(parse_userinfo(OAuthProvider::Google, &body), None);
        assert_eq!(
            parse_userinfo(OAuthProvider::X, &json!({ "id": "1" })),
            None
        );
    }

    fn assert_identity(
        provider: OAuthProvider,
        body: Value,
        subject: &str,
        email: Option<&str>,
        display_name: &str,
    ) {
        let expected = OAuthIdentity {
            subject: subject.into(),
            email: email.map(Into::into),
            display_name: Some(display_name.into()),
        };
        assert_eq!(parse_userinfo(provider, &body), Some(expected));
    }
}
