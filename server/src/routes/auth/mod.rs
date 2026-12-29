//! `/auth/*` endpoints and the session middlewares.

mod cookie;
mod login;
mod logout;
mod me;
mod router;
mod session;
mod update_me;

pub use router::{protected_router, public_router, session_router};
pub use session::{load_session, require_session};
