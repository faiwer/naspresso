//! `/media/*` endpoints: derived views of files under `STORAGE`.

mod peek;
mod preview;
mod router;

pub use router::router;
