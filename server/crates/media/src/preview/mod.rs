//! AVIF views of images: a few preview sizes, or one box for peek.
//! Doesn't cache them.

mod error;
mod peek;
mod render;
mod resize;
mod size;

pub use error::PreviewError;
pub use peek::{
    Peek, classify_peek_file, classify_peek_reader, render_box_file, render_box_reader, require_box,
};
pub use render::{Rendered, render, render_reader};
pub use size::PreviewSize;
