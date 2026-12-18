use super::PreviewError;

/// A preview's longest side. Smaller images aren't upscaled.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PreviewSize {
    S128,
    S256,
    S512,
    S1024,
    S1536,
    S2048,
    S2880,
}

impl PreviewSize {
    /// Largest first: each size is resized from the previous one.
    pub(super) const THUMBNAILS: [PreviewSize; 3] =
        [PreviewSize::S512, PreviewSize::S256, PreviewSize::S128];

    pub fn is_thumbnail(self) -> bool {
        matches!(self, Self::S128 | Self::S256 | Self::S512)
    }

    pub fn px(self) -> u32 {
        match self {
            PreviewSize::S128 => 128,
            PreviewSize::S256 => 256,
            PreviewSize::S512 => 512,
            PreviewSize::S1024 => 1024,
            PreviewSize::S1536 => 1536,
            PreviewSize::S2048 => 2048,
            PreviewSize::S2880 => 2880,
        }
    }
}

impl TryFrom<u32> for PreviewSize {
    type Error = PreviewError;

    fn try_from(px: u32) -> Result<Self, Self::Error> {
        match px {
            128 => Ok(Self::S128),
            256 => Ok(Self::S256),
            512 => Ok(Self::S512),
            1024 => Ok(Self::S1024),
            1536 => Ok(Self::S1536),
            2048 => Ok(Self::S2048),
            2880 => Ok(Self::S2880),
            _ => Err(PreviewError::InvalidSize(px)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_only_known_sizes() {
        for size in [128, 256, 512, 1024, 1536, 2048, 2880] {
            assert_eq!(PreviewSize::try_from(size).unwrap().px(), size);
        }
        for size in [0, 300, 768, 4096] {
            assert!(PreviewSize::try_from(size).is_err());
        }
    }
}
