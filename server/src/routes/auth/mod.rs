//! `/auth/*` endpoints and the session middlewares.

mod change_password;
mod cookie;
mod login;
mod logout;
mod me;
mod router;
mod session;
mod update_me;

pub(in crate::routes) use cookie::{renewed_session_cookie, session_cookie};
pub use router::{protected_router, public_router, session_router};
pub(in crate::routes) use session::Identity;
pub use session::{load_session, require_permission, require_session};
