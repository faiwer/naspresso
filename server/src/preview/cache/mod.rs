//! Render a preview on demand and serve it from `CACHE`.

mod error;
mod preview_cache;
mod render;
mod sealed;

#[cfg(test)]
mod tests;

pub use error::PreviewCacheError;
pub use preview_cache::{OpenNpe, Peeked, Preview, PreviewCache};
