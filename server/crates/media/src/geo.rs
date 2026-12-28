//! Where a photo was taken, packed in 6 bytes: 24 bits per coordinate, which
//! is within 1.2 m of the original.

use serde::Serialize;

use crate::country::find_country;

const MAX_STEP: u32 = (1 << 24) - 1;
const LATITUDE_SPAN: f64 = 180.;
const LONGITUDE_SPAN: f64 = 360.;

/// Packed values that aren't points. Both would be next to the South Pole.
const NONE: (u32, u32) = (0, 0);
const UNKNOWN: (u32, u32) = (1, 1);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Geo {
    None,
    /// The file has EXIF this probe can't read cheaply.
    Unknown,
    #[serde(untagged)]
    At(GeoPoint),
}

impl Geo {
    pub const PACKED_LEN: usize = 6;

    pub fn to_bytes(self) -> [u8; Self::PACKED_LEN] {
        let (latitude, longitude) = match self {
            Self::None => NONE,
            Self::Unknown => UNKNOWN,
            Self::At(point) => (point.latitude, point.longitude),
        };
        let [a, b, c, _] = latitude.to_le_bytes();
        let [d, e, f, _] = longitude.to_le_bytes();
        [a, b, c, d, e, f]
    }

    pub fn from_bytes([a, b, c, d, e, f]: [u8; Self::PACKED_LEN]) -> Self {
        let latitude = u32::from_le_bytes([a, b, c, 0]);
        let longitude = u32::from_le_bytes([d, e, f, 0]);
        match (latitude, longitude) {
            NONE => Self::None,
            UNKNOWN => Self::Unknown,
            _ => Self::At(GeoPoint {
                latitude,
                longitude,
            }),
        }
    }
}

/// A position in 24-bit steps, from -90° of latitude and -180° of longitude.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(into = "Degrees")]
pub struct GeoPoint {
    latitude: u32,
    longitude: u32,
}

impl GeoPoint {
    /// `None` if out of range, or exactly 0°, 0°, which cameras write without
    /// a GPS fix.
    pub fn from_degrees(latitude: f64, longitude: f64) -> Option<Self> {
        if latitude == 0. && longitude == 0. {
            return None;
        }
        Some(Self {
            latitude: to_step(latitude, LATITUDE_SPAN)?,
            longitude: to_step(longitude, LONGITUDE_SPAN)?,
        })
    }

    pub fn latitude(self) -> f64 {
        to_degrees(self.latitude, LATITUDE_SPAN)
    }

    pub fn longitude(self) -> f64 {
        to_degrees(self.longitude, LONGITUDE_SPAN)
    }
}

/// [`GeoPoint`] on the wire.
#[derive(Serialize)]
struct Degrees {
    lat: f64,
    lng: f64,
    country: Option<&'static str>,
}

impl From<GeoPoint> for Degrees {
    fn from(point: GeoPoint) -> Self {
        let (lat, lng) = (point.latitude(), point.longitude());
        Self {
            lat,
            lng,
            country: find_country(lat, lng),
        }
    }
}

fn to_step(degrees: f64, span: f64) -> Option<u32> {
    let half = span / 2.;
    // NaN is in no range.
    (-half..=half)
        .contains(&degrees)
        .then(|| ((degrees + half) / span * f64::from(MAX_STEP)).round() as u32)
}

/// Rounded to 5 decimals, 1.1 m: more would be noise.
fn to_degrees(step: u32, span: f64) -> f64 {
    let degrees = f64::from(step) / f64::from(MAX_STEP) * span - span / 2.;
    (degrees * 1e5).round() / 1e5
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_points_within_half_a_step() {
        let points = [
            (48.85837, 2.29448),
            (-33.85678, 151.21530),
            (-22.95191, -43.21049),
            (40.68925, -74.04450),
            (0., 10.),
            (90., 180.),
        ];
        for (latitude, longitude) in points {
            let geo = Geo::At(GeoPoint::from_degrees(latitude, longitude).unwrap());
            let Geo::At(point) = Geo::from_bytes(geo.to_bytes()) else {
                panic!("not a point: {latitude}, {longitude}");
            };
            assert_eq!(Geo::At(point), geo);
            // Half a step, plus the rounding to 5 decimals.
            let within = |span: f64| span / f64::from(MAX_STEP) / 2. + 0.000_005_1;
            assert!((point.latitude() - latitude).abs() <= within(LATITUDE_SPAN));
            assert!((point.longitude() - longitude).abs() <= within(LONGITUDE_SPAN));
        }
    }

    #[test]
    fn reserves_two_values() {
        assert_eq!(Geo::None.to_bytes(), [0; 6]);
        assert_eq!(Geo::Unknown.to_bytes(), [1, 0, 0, 1, 0, 0]);
        for geo in [Geo::None, Geo::Unknown] {
            assert_eq!(Geo::from_bytes(geo.to_bytes()), geo);
        }
    }

    #[test]
    fn rejects_impossible_positions_and_a_missing_fix() {
        let rejected = [
            (0., 0.),
            (90.1, 0.),
            (-90.1, 0.),
            (0., 180.1),
            (0., -180.1),
            (f64::NAN, 1.),
            (1., f64::INFINITY),
        ];
        for (latitude, longitude) in rejected {
            assert_eq!(GeoPoint::from_degrees(latitude, longitude), None);
        }
    }
}
