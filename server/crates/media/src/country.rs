//! Which country a position is in, from simplified OpenStreetMap borders.

use std::sync::LazyLock;

use country_boundaries::{BOUNDARIES_ODBL_360X180, CountryBoundaries, LatLon};

static BOUNDARIES: LazyLock<CountryBoundaries> = LazyLock::new(|| {
    CountryBoundaries::from_reader(BOUNDARIES_ODBL_360X180).expect("bundled borders are valid")
});

/// Sevastopol and Crimea, which the borders put in both Ukraine and Russia
/// while listing only the latter as a country.
const UKRAINIAN_REGIONS: [&str; 2] = ["UA-40", "UA-43"];

/// Parses the borders, about 10 ms, so that no request has to wait for it.
pub fn preload_countries() {
    LazyLock::force(&BOUNDARIES);
}

/// Two-letter code. A territory with its own code wins over the country it
/// belongs to: `PR`, not `US`.
pub(crate) fn find_country(latitude: f64, longitude: f64) -> Option<&'static str> {
    // Smallest area first. Subdivisions have a dash: `AU-NSW`.
    let ids = BOUNDARIES.ids(LatLon::new(latitude, longitude).ok()?);
    if ids.iter().any(|id| UKRAINIAN_REGIONS.contains(id)) {
        return Some("UA");
    }
    ids.into_iter().find(|id| !id.contains('-'))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_most_specific_country() {
        let places = [
            ("Paris", 48.8584, 2.2945, Some("FR")),
            ("Sydney", -33.8568, 151.2153, Some("AU")),
            ("San Juan", 18.47068, -66.12185, Some("PR")),
            ("Hong Kong", 22.2849, 114.1577, Some("HK")),
            ("Atlantic", 30., -40., None),
        ];
        for (name, latitude, longitude, country) in places {
            assert_eq!(find_country(latitude, longitude), country, "{name}");
        }
    }

    #[test]
    fn occupied_regions_are_ukraine() {
        let places = [
            ("Sevastopol", 44.6054, 33.5220, "UA"),
            ("Simferopol", 44.9521, 34.1024, "UA"),
            ("Kerch", 45.3563, 36.4674, "UA"),
            ("Donetsk", 48.0159, 37.8029, "UA"),
            ("Luhansk", 48.5740, 39.3078, "UA"),
            ("Melitopol", 46.8489, 35.3675, "UA"),
            ("Krasnodar", 45.0355, 38.9753, "RU"),
        ];
        for (name, latitude, longitude, country) in places {
            assert_eq!(find_country(latitude, longitude), Some(country), "{name}");
        }
    }
}
