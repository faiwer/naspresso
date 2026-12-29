//! CLI subcommands. The server starts when none is given.

mod crypto;
mod user;

pub use crypto::run as crypto;
pub use user::run as user;
