use chrono::{
    DateTime, Utc,
    serde::{ts_milliseconds, ts_milliseconds_option},
};
use serde::Serialize;

#[derive(Serialize)]
pub struct Dir {
    pub name: String,
    /// Path of the directory this one is in, not its own: `/photos` for
    /// `/photos/paris`. `/` at the top of `STORAGE`.
    pub location: String,
    #[serde(with = "ts_milliseconds")]
    pub modified_at: DateTime<Utc>,
    /// `None` when the filesystem doesn't record it.
    #[serde(with = "ts_milliseconds_option")]
    pub created_at: Option<DateTime<Utc>>,
}
