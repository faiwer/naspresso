use std::io;

use thiserror::Error;

use crate::{av1, jpeg, jxl, yuv};

#[derive(Debug, Error)]
pub enum PreviewError {
    #[error("preview size must be 128, 256, 512, 1024, 1536, 2048 or 2880, got {0}")]
    InvalidSize(u32),

    #[error("width and height must be at least 1")]
    ZeroSide,

    #[error("can't make a preview of {0}")]
    UnsupportedFormat(&'static str),

    #[error("can't peek an animated image")]
    Animated,

    #[error("previews of this kind of HDR image aren't supported yet")]
    HdrUnsupported,

    #[error("can't decode the image: {0}")]
    Decode(String),

    #[error("can't encode the preview: {0}")]
    Encode(String),

    #[error(transparent)]
    Io(#[from] io::Error),
}

impl From<jpeg::decode::DecodeError> for PreviewError {
    fn from(e: jpeg::decode::DecodeError) -> Self {
        Self::Decode(e.to_string())
    }
}

impl From<jxl::decode::DecodeError> for PreviewError {
    fn from(e: jxl::decode::DecodeError) -> Self {
        Self::Decode(e.to_string())
    }
}

impl From<yuv::DecodeError> for PreviewError {
    fn from(e: yuv::DecodeError) -> Self {
        Self::Decode(e.to_string())
    }
}

impl From<av1::EncodeError> for PreviewError {
    fn from(e: av1::EncodeError) -> Self {
        Self::Encode(e.to_string())
    }
}
