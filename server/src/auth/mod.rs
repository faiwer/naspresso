//! Password sign-in and sessions. Knows nothing about HTTP.

mod error;
mod session;
mod sign_in;
mod token;

pub use error::AuthError;
pub use session::{Session, resume_session};
pub use sign_in::{SignedIn, sign_in};
pub use token::SESSION_LIFETIME;
#[cfg(test)]
pub(crate) use token::issue_token;
