use thiserror::Error;

use super::tile::{MAX_TILES, MAX_ZOOM, MIN_ZOOM};

/// What's wrong with a requested tile or area.
#[derive(Debug, PartialEq, Eq, Error)]
pub enum GeoError {
    #[error("z must be between {MIN_ZOOM} and {MAX_ZOOM}")]
    InvalidZoom,

    #[error("x and y must be tiles of this zoom")]
    TileOutOfRange,

    #[error("min_x and min_y must not be above max_x and max_y")]
    SwappedBounds,

    #[error("the area must have at most {MAX_TILES} tiles")]
    TooManyTiles,
}
