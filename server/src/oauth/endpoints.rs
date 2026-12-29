use super::OAuthProvider;

pub(super) struct Endpoints {
    pub(super) auth_url: String,
    pub(super) token_url: String,
    pub(super) userinfo_url: String,
    /// Only GitHub needs a separate request for the email.
    pub(super) emails_url: Option<String>,
    pub(super) scopes: &'static [&'static str],
}

impl Endpoints {
    /// `base` replaces the provider's own URLs with
    /// `{base}/{provider}/authorize|token|userinfo|emails`.
    pub(super) fn new(provider: OAuthProvider, base: Option<&str>) -> Self {
        let mut endpoints = public_endpoints(provider);
        if let Some(base) = base {
            let provider = provider.as_str();
            endpoints.auth_url = format!("{base}/{provider}/authorize");
            endpoints.token_url = format!("{base}/{provider}/token");
            endpoints.userinfo_url = format!("{base}/{provider}/userinfo");
            endpoints.emails_url = endpoints
                .emails_url
                .map(|_| format!("{base}/{provider}/emails"));
        }
        endpoints
    }
}

fn public_endpoints(provider: OAuthProvider) -> Endpoints {
    match provider {
        OAuthProvider::Google => Endpoints {
            auth_url: "https://accounts.google.com/o/oauth2/v2/auth".into(),
            token_url: "https://oauth2.googleapis.com/token".into(),
            userinfo_url: "https://openidconnect.googleapis.com/v1/userinfo".into(),
            emails_url: None,
            scopes: &["openid", "email", "profile"],
        },
        OAuthProvider::Facebook => Endpoints {
            auth_url: "https://www.facebook.com/v19.0/dialog/oauth".into(),
            token_url: "https://graph.facebook.com/v19.0/oauth/access_token".into(),
            userinfo_url: "https://graph.facebook.com/me?fields=id,name,email".into(),
            emails_url: None,
            scopes: &["email", "public_profile"],
        },
        OAuthProvider::X => Endpoints {
            auth_url: "https://twitter.com/i/oauth2/authorize".into(),
            token_url: "https://api.twitter.com/2/oauth2/token".into(),
            userinfo_url: "https://api.twitter.com/2/users/me".into(),
            emails_url: None,
            scopes: &["tweet.read", "users.read"],
        },
        OAuthProvider::Microsoft => Endpoints {
            auth_url: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize".into(),
            token_url: "https://login.microsoftonline.com/common/oauth2/v2.0/token".into(),
            userinfo_url: "https://graph.microsoft.com/oidc/userinfo".into(),
            emails_url: None,
            scopes: &["openid", "email", "profile"],
        },
        OAuthProvider::Github => Endpoints {
            auth_url: "https://github.com/login/oauth/authorize".into(),
            token_url: "https://github.com/login/oauth/access_token".into(),
            userinfo_url: "https://api.github.com/user".into(),
            emails_url: Some("https://api.github.com/user/emails".into()),
            scopes: &["read:user", "user:email"],
        },
    }
}
