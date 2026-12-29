//! User accounts. Knows nothing about HTTP.

mod error;
mod password;
mod permissions;
mod store;
mod validate;

pub use error::UserError;
pub use permissions::Permissions;
pub use store::{NewUser, create_user, find_id_by_login, set_password};
pub use validate::{check_password, parse_email, parse_login, parse_name};
