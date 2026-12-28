use chrono::{
    DateTime, Utc,
    serde::{ts_milliseconds, ts_milliseconds_option},
};
use media::ImageMetadata;
use serde::Serialize;

#[derive(Serialize)]
pub struct File {
    pub name: String,
    /// Path of the directory the file is in, e.g. `/photos/paris`. `/` at the
    /// top of `STORAGE`.
    pub location: String,
    #[serde(with = "ts_milliseconds")]
    pub modified_at: DateTime<Utc>,
    /// `None` when the filesystem doesn't record it.
    #[serde(with = "ts_milliseconds_option")]
    pub created_at: Option<DateTime<Utc>>,
    /// Bytes.
    pub size: u64,
    /// By magic bytes for images, by extension for everything else.
    pub mime: String,
    /// `None` for non-images and for images whose headers couldn't be read.
    pub image: Option<ImageMetadata>,
    /// Whether previews of the current version are cached, so asking for one
    /// won't wait for a render.
    pub has_preview: bool,
    /// On-disk name when `name` was decoded from it. `None` for a normal file.
    pub original_name: Option<String>,
}
