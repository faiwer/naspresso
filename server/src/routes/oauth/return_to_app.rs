use axum::response::Redirect;

use crate::config::Config;

/// How a flow ended. The app reads it from the URL it comes back to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum FlowOutcome {
    LoggedIn,
    Linked,
    /// Nobody has connected this account.
    NotLinked,
    /// Another user has connected this account.
    LinkTaken,
    /// The user is disabled.
    Banned,
    /// The user declined on the provider's page.
    Denied,
    /// The callback doesn't belong to a flow started in this browser, or the
    /// flow has expired.
    BadState,
    /// Connecting an account needs the session of the user who started it.
    SignedOut,
    Failed,
}

impl FlowOutcome {
    fn query(self) -> &'static str {
        match self {
            FlowOutcome::LoggedIn => "oauth=logged_in",
            FlowOutcome::Linked => "oauth=linked",
            FlowOutcome::NotLinked => "oauth_error=not_linked",
            FlowOutcome::LinkTaken => "oauth_error=link_taken",
            FlowOutcome::Banned => "oauth_error=banned",
            FlowOutcome::Denied => "oauth_error=denied",
            FlowOutcome::BadState => "oauth_error=bad_state",
            FlowOutcome::SignedOut => "oauth_error=signed_out",
            FlowOutcome::Failed => "oauth_error=failed",
        }
    }
}

/// `return_to` must come from [`safe_return_to`].
pub(super) fn return_to_app(config: &Config, return_to: &str, outcome: FlowOutcome) -> Redirect {
    let separator = if return_to.contains('?') { '&' } else { '?' };
    let query = outcome.query();
    Redirect::to(&format!(
        "{}{return_to}{separator}{query}",
        config.public_url
    ))
}

/// Browsers drop cookies over 4 KB, and the flow cookie holds the path.
const RETURN_TO_MAX_LEN: usize = 2000;

/// Accepts only a path inside the app, percent-encoded and without a fragment,
/// which would swallow the outcome. Anything else becomes `/`, so a link can't
/// use the flow to send people to another site.
pub(super) fn safe_return_to(raw: Option<&str>) -> &str {
    raw.filter(|path| {
        path.len() <= RETURN_TO_MAX_LEN
            && path.starts_with('/')
            && !path.starts_with("//")
            && path
                .chars()
                .all(|char| char.is_ascii_graphic() && !matches!(char, '\\' | '#'))
    })
    .unwrap_or("/")
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use axum::{http::header, response::IntoResponse};

    use super::*;

    #[test]
    fn keeps_a_path_inside_the_app() {
        for path in ["/", "/settings/authorization", "/storage/a%20b?c=d"] {
            assert_eq!(safe_return_to(Some(path)), path);
        }
    }

    #[test]
    fn refuses_other_sites_and_broken_paths() {
        for path in [
            "https://evil.example",
            "//evil.example",
            "/\\evil.example",
            "/a\r\nb",
            "/a b",
            "/a#b",
            "",
        ] {
            assert_eq!(safe_return_to(Some(path)), "/", "{path}");
        }
        assert_eq!(safe_return_to(None), "/");
    }

    #[test]
    fn refuses_a_path_too_long_for_the_cookie() {
        let longest = format!("/{}", "a".repeat(RETURN_TO_MAX_LEN - 1));
        assert_eq!(safe_return_to(Some(&longest)), longest);
        assert_eq!(safe_return_to(Some(&format!("{longest}a"))), "/");
    }

    #[test]
    fn the_outcome_joins_an_existing_query() {
        assert_eq!(
            location("/a", FlowOutcome::LoggedIn),
            "http://localhost:5173/a?oauth=logged_in"
        );
        assert_eq!(
            location("/a?b=c", FlowOutcome::Failed),
            "http://localhost:5173/a?b=c&oauth_error=failed"
        );
    }

    fn location(return_to: &str, outcome: FlowOutcome) -> String {
        let config = Config::for_test(PathBuf::new(), PathBuf::new());
        let response = return_to_app(&config, return_to, outcome).into_response();
        let location = response.headers()[header::LOCATION].to_str().unwrap();
        location.to_owned()
    }
}
