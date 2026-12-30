use super::GeoError;

pub(super) const MIN_ZOOM: i32 = 3;
pub(super) const MAX_ZOOM: i32 = 25;
/// A 4K screen needs about 2,000.
pub(super) const MAX_TILES: i64 = 4096;

/// A tile that exists. `y` counts south from the top of the world.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct XyzTile {
    pub(super) z: i32,
    pub(super) x: i32,
    pub(super) y: i32,
}

impl XyzTile {
    pub fn new(z: i32, x: i32, y: i32) -> Result<Self, GeoError> {
        if !(MIN_ZOOM..=MAX_ZOOM).contains(&z) {
            return Err(GeoError::InvalidZoom);
        }
        let columns = 0..1 << z;
        if !columns.contains(&x) || !columns.contains(&y) {
            return Err(GeoError::TileOutOfRange);
        }
        Ok(Self { z, x, y })
    }
}

/// A rectangle of up to [`MAX_TILES`] existing tiles. The bounds are inclusive.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct XyzBounds {
    pub(super) z: i32,
    pub(super) min_x: i32,
    pub(super) min_y: i32,
    pub(super) max_x: i32,
    pub(super) max_y: i32,
}

impl XyzBounds {
    pub fn new(
        z: i32,
        (min_x, min_y): (i32, i32),
        (max_x, max_y): (i32, i32),
    ) -> Result<Self, GeoError> {
        XyzTile::new(z, min_x, min_y)?;
        XyzTile::new(z, max_x, max_y)?;
        if min_x > max_x || min_y > max_y {
            return Err(GeoError::SwappedBounds);
        }
        if i64::from(max_x - min_x + 1) * i64::from(max_y - min_y + 1) > MAX_TILES {
            return Err(GeoError::TooManyTiles);
        }
        Ok(Self {
            z,
            min_x,
            min_y,
            max_x,
            max_y,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zoom_is_from_3_to_25() {
        for z in [3, 25] {
            assert!(XyzTile::new(z, 0, 0).is_ok(), "{z}");
        }
        for z in [i32::MIN, -1, 2, 26, i32::MAX] {
            assert_eq!(XyzTile::new(z, 0, 0), Err(GeoError::InvalidZoom), "{z}");
        }
    }

    #[test]
    fn a_tile_is_inside_the_world() {
        for z in [3, 25] {
            let end = 1 << z;
            assert!(XyzTile::new(z, end - 1, end - 1).is_ok());
            for (x, y) in [(end, 0), (0, end), (-1, 0), (0, -1)] {
                assert_eq!(XyzTile::new(z, x, y), Err(GeoError::TileOutOfRange));
            }
        }
    }

    #[test]
    fn bounds_are_inclusive_and_ordered() {
        assert!(XyzBounds::new(8, (5, 5), (5, 5)).is_ok());
        for (min, max) in [((6, 5), (5, 5)), ((5, 6), (5, 5))] {
            assert_eq!(XyzBounds::new(8, min, max), Err(GeoError::SwappedBounds));
        }
        assert_eq!(
            XyzBounds::new(8, (0, 0), (256, 0)),
            Err(GeoError::TileOutOfRange)
        );
    }

    #[test]
    fn an_area_has_up_to_4096_tiles() {
        assert!(XyzBounds::new(10, (0, 0), (63, 63)).is_ok());
        assert_eq!(
            XyzBounds::new(10, (0, 0), (63, 64)),
            Err(GeoError::TooManyTiles)
        );
        // Its tile count doesn't fit in 32 bits.
        let last = (1 << 25) - 1;
        assert_eq!(
            XyzBounds::new(25, (0, 0), (last, last)),
            Err(GeoError::TooManyTiles)
        );
    }
}
