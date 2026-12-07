use std::io;

use media::preview::PreviewError;
use thiserror::Error;

use crate::cancel::Cancelled;

#[derive(Debug, Error)]
pub enum PreviewCacheError {
    #[error(transparent)]
    Preview(#[from] PreviewError),

    /// Cancelled while waiting for a render slot.
    #[error(transparent)]
    Cancelled(#[from] Cancelled),

    /// The vault key does not open this `.npe` file.
    #[error("cannot decrypt the file")]
    Decrypt,
}

impl From<io::Error> for PreviewCacheError {
    fn from(err: io::Error) -> Self {
        Self::Preview(err.into())
    }
}
