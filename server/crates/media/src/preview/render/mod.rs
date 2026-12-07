//! Decode an image into one AVIF per requested size.

mod decode;
mod encode;
mod heif;
mod jpeg;
mod jxl;
mod pyramid;
mod rendered;

pub use rendered::{Rendered, render, render_reader};

pub(super) use rendered::render_fitted;
