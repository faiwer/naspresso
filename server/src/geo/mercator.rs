//! Web Mercator metres (EPSG:3857) to degrees.

const WEB_MERCATOR_RADIUS_M: f64 = 6_378_137.0;
/// Where the square world ends.
const WEB_MERCATOR_MAX_LAT: f64 = 85.051_128_779_806_59;

/// Clamped, because π in degrees can come out slightly above 180.
pub(super) fn mercator_x_m_to_lon(x_m: f64) -> f64 {
    (x_m / WEB_MERCATOR_RADIUS_M)
        .to_degrees()
        .clamp(-180.0, 180.0)
}

pub(super) fn mercator_y_m_to_lat(y_m: f64) -> f64 {
    (y_m / WEB_MERCATOR_RADIUS_M)
        .sinh()
        .atan()
        .to_degrees()
        .clamp(-WEB_MERCATOR_MAX_LAT, WEB_MERCATOR_MAX_LAT)
}

#[cfg(test)]
mod tests {
    use std::f64::consts::PI;

    use super::*;

    const HALF_EQUATOR_M: f64 = PI * WEB_MERCATOR_RADIUS_M;

    fn assert_close(actual: f64, expected: f64) {
        assert!((actual - expected).abs() < 1e-9, "{actual} vs {expected}");
    }

    #[test]
    fn the_origin_is_zero_degrees() {
        assert_close(mercator_x_m_to_lon(0.0), 0.0);
        assert_close(mercator_y_m_to_lat(0.0), 0.0);
    }

    #[test]
    fn the_edges_of_the_world_stay_in_range() {
        for sign in [-1.0, 1.0] {
            let lon = mercator_x_m_to_lon(sign * HALF_EQUATOR_M);
            assert_close(lon, sign * 180.0);
            assert!(lon.abs() <= 180.0);

            let lat = mercator_y_m_to_lat(sign * HALF_EQUATOR_M);
            assert_close(lat, sign * WEB_MERCATOR_MAX_LAT);
            assert!(lat.abs() <= WEB_MERCATOR_MAX_LAT);
        }
    }

    #[test]
    fn known_places_round_trip() {
        for (lat, lon) in [(48.85837, 2.29448), (-33.85678, 151.2153)] {
            let x_m = f64::to_radians(lon) * WEB_MERCATOR_RADIUS_M;
            let y_m = f64::to_radians(lat).tan().asinh() * WEB_MERCATOR_RADIUS_M;
            assert_close(mercator_x_m_to_lon(x_m), lon);
            assert_close(mercator_y_m_to_lat(y_m), lat);
        }
    }
}
