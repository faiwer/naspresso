use bitflags::bitflags;

bitflags! {
    /// What a user may do, stored in `users.permissions`. The bits are
    /// persisted, so never renumber them.
    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub struct Permissions: i32 {
        /// Clearing it disables the account.
        const SIGN_IN = 1 << 0;
        const MANAGE_USERS = 1 << 1;
        const MANAGE_SETTINGS = 1 << 2;
    }
}
