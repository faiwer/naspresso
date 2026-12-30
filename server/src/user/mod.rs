//! User accounts. Knows nothing about HTTP.

mod error;
mod password;
mod permissions;
mod store;
mod validate;

pub use error::UserError;
pub use password::verify_password;
pub use permissions::Permissions;
pub use store::{
    NewUser, ProfileUpdate, User, UserRecord, UserUpdate, check_current_password, create_user,
    delete_user, find_credentials, find_id_by_login, find_user, list_users, record_sign_in,
    set_password, update_profile, update_user,
};
pub use validate::{check_password, parse_email, parse_login, parse_name};
