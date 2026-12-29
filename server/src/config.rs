use std::{
    env,
    num::{NonZeroU32, NonZeroUsize},
    path::{Path, PathBuf},
    str::FromStr,
};

use base64::{Engine, engine::general_purpose::STANDARD};
use sqlx::postgres::PgConnectOptions;
use thiserror::Error;

const MANIFEST_DIR: &str = env!("CARGO_MANIFEST_DIR");

#[derive(Debug, Clone)]
pub struct Config {
    /// Interface to listen on. `HOST` env var; an IP or a hostname like `localhost`.
    pub host: String,
    /// `PORT` env var.
    pub port: u16,
    /// Public mount of the API, used as the cookie `Path`. `API_PREFIX` env
    /// var. A trailing slash is dropped, except when the prefix is `/`.
    pub api_prefix: String,
    /// Key that seals an unlocked password key into the `npe.` cookie.
    /// `NPE_SEAL_KEY` env var: standard base64 of exactly 32 bytes.
    pub npe_seal_key: SecretKey,
    /// Key that signs session tokens. `JWT_SECRET` env var, in the same format as
    /// `NPE_SEAL_KEY`. Changing it signs everybody out.
    pub jwt_secret: SecretKey,
    /// Whether browsers reach the server over HTTPS, which marks cookies `Secure`.
    /// `HTTPS` env var: `true` or `false`.
    pub https: bool,
    /// Origin of the site as browsers see it, like `https://nas.example.com`.
    /// OAuth callback URLs start with it, so they must be registered with the
    /// providers in the same form. `PUBLIC_URL` env var. A trailing slash is
    /// dropped.
    pub public_url: String,
    /// Replaces every OAuth provider with a fake one, for E2E tests only:
    /// `{base}/{provider}/authorize|token|userinfo|emails`. Optional
    /// `OAUTH_ENDPOINT_BASE` env var.
    pub oauth_endpoint_base: Option<String>,
    /// Postgres to connect to. `DATABASE_URL` env var:
    /// `postgres://user:password@host:port/database`.
    pub database_url: DatabaseUrl,
    /// Upper limit of the connection pool. `DATABASE_MAX_CONNECTIONS` env var.
    pub database_max_connections: NonZeroU32,
    /// Root directory served by `/storage/*`. `STORAGE` env var. A relative
    /// path is resolved against the `server/` directory, where `.env` lives.
    /// Canonicalized at startup, so it's absolute and known to be an existing
    /// directory.
    pub storage: PathBuf,
    /// Where derived files, like thumbnails, are kept. `CACHE` env var. Resolved
    /// like `storage`, but created at startup if missing: it's disposable.
    pub cache: PathBuf,
    /// AVIF quality of previews, `1..=100`. `PREVIEW_QUALITY` env var.
    pub preview_quality: f32,
    /// AVIF encoding speed of previews, `1..=10`, slowest to fastest.
    /// `PREVIEW_SPEED` env var.
    pub preview_speed: u8,
    /// How many thumbnail bundles may render at once; the rest wait in order.
    /// `PREVIEW_WORKERS` env var.
    pub preview_workers: NonZeroUsize,
}

/// 32-byte server key. `Debug` redacts it.
#[derive(Clone)]
pub struct SecretKey([u8; 32]);

impl SecretKey {
    #[cfg(test)]
    pub(crate) fn for_test() -> Self {
        Self([0; 32])
    }

    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl std::fmt::Debug for SecretKey {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("SecretKey(..)")
    }
}

/// Parsed connection string. `Debug` redacts it, since it holds a password.
#[derive(Clone)]
pub struct DatabaseUrl(PgConnectOptions);

impl DatabaseUrl {
    pub fn connect_options(&self) -> &PgConnectOptions {
        &self.0
    }
}

impl FromStr for DatabaseUrl {
    type Err = sqlx::Error;

    fn from_str(raw: &str) -> Result<Self, Self::Err> {
        raw.parse().map(Self)
    }
}

impl std::fmt::Debug for DatabaseUrl {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("DatabaseUrl(..)")
    }
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("invalid value for {var}: {source}")]
    InvalidValue {
        var: &'static str,
        #[source]
        source: Box<dyn std::error::Error + Send + Sync>,
    },

    #[error("required env var {0} is not set")]
    Missing(&'static str),

    #[error("{var} must point to an existing directory, got {path:?}")]
    NotADirectory { var: &'static str, path: PathBuf },
}

impl Config {
    /// Read the config from the environment, after loading `server/.env` into it.
    pub fn from_env() -> Result<Self, ConfigError> {
        // Resolved at compile time so the dev `.env` is found from any working directory.
        // A missing file is fine: deploys inject env vars directly. Variables already
        // set in the environment win over the file.
        let _ = dotenvy::from_filename(Path::new(MANIFEST_DIR).join(".env"));

        Ok(Self {
            host: parse_env("HOST")?,
            port: parse_env("PORT")?,
            api_prefix: api_prefix(&parse_env::<String>("API_PREFIX")?)?,
            npe_seal_key: secret_key("NPE_SEAL_KEY", &parse_env::<String>("NPE_SEAL_KEY")?)?,
            jwt_secret: secret_key("JWT_SECRET", &parse_env::<String>("JWT_SECRET")?)?,
            https: parse_env("HTTPS")?,
            public_url: public_url(&parse_env::<String>("PUBLIC_URL")?)?,
            oauth_endpoint_base: env::var("OAUTH_ENDPOINT_BASE")
                .ok()
                .map(|raw| raw.trim().trim_end_matches('/').to_owned())
                .filter(|base| !base.is_empty()),
            database_url: parse_env("DATABASE_URL")?,
            database_max_connections: parse_env("DATABASE_MAX_CONNECTIONS")?,
            storage: parse_dir_env("STORAGE")?,
            cache: parse_created_dir_env("CACHE")?,
            preview_quality: parse_ranged_env("PREVIEW_QUALITY", 1.0, 100.0)?,
            preview_speed: parse_ranged_env("PREVIEW_SPEED", 1, 10)?,
            preview_workers: parse_env("PREVIEW_WORKERS")?,
        })
    }

    /// Fast, low-quality previews and a database that doesn't exist.
    #[cfg(test)]
    pub(crate) fn for_test(storage: PathBuf, cache: PathBuf) -> Self {
        Self {
            host: "127.0.0.1".into(),
            port: 0,
            api_prefix: "/api".into(),
            npe_seal_key: SecretKey::for_test(),
            jwt_secret: SecretKey::for_test(),
            https: false,
            public_url: "http://localhost:5173".into(),
            oauth_endpoint_base: None,
            database_url: "postgres://localhost/unused".parse().unwrap(),
            database_max_connections: NonZeroU32::MIN,
            storage,
            cache,
            preview_quality: 40.0,
            preview_speed: 10,
            preview_workers: NonZeroUsize::MIN,
        }
    }
}

/// Like [`parse_env`], but only `min..=max` is valid.
fn parse_ranged_env<T>(var: &'static str, min: T, max: T) -> Result<T, ConfigError>
where
    T: std::str::FromStr + PartialOrd + std::fmt::Display + Copy,
    T::Err: std::error::Error + Send + Sync + 'static,
{
    let value = parse_env::<T>(var)?;
    if !(min..=max).contains(&value) {
        return Err(ConfigError::InvalidValue {
            var,
            source: format!("must be {min} to {max}, got {value}").into(),
        });
    }
    Ok(value)
}

fn api_prefix(raw: &str) -> Result<String, ConfigError> {
    let trimmed = raw.trim();
    let invalid = || ConfigError::InvalidValue {
        var: "API_PREFIX",
        source: "must be an absolute path".into(),
    };
    if !trimmed.starts_with('/')
        || trimmed
            .chars()
            .any(|char| char.is_whitespace() || char == ';' || char.is_control())
    {
        return Err(invalid());
    }
    if trimmed == "/" {
        return Ok(trimmed.to_owned());
    }
    Ok(trimmed.trim_end_matches('/').to_owned())
}

fn public_url(raw: &str) -> Result<String, ConfigError> {
    let url = raw.trim().trim_end_matches('/');
    let host = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
        .unwrap_or_default();
    let is_origin = !host.is_empty()
        && host
            .chars()
            .all(|char| char.is_ascii_graphic() && !matches!(char, '/' | '?' | '#' | '@'));
    if !is_origin {
        return Err(ConfigError::InvalidValue {
            var: "PUBLIC_URL",
            source: "must be an origin, like https://nas.example.com".into(),
        });
    }
    Ok(url.to_owned())
}

fn secret_key(var: &'static str, raw: &str) -> Result<SecretKey, ConfigError> {
    let bytes = STANDARD
        .decode(raw.trim())
        .map_err(|error| ConfigError::InvalidValue {
            var,
            source: Box::new(error),
        })?;
    let bytes: [u8; 32] = bytes
        .try_into()
        .map_err(|bytes: Vec<u8>| ConfigError::InvalidValue {
            var,
            source: format!("must decode to 32 bytes, got {}", bytes.len()).into(),
        })?;
    Ok(SecretKey(bytes))
}

/// Read and parse a required env var. Unset and blank both count as missing.
fn parse_env<T>(var: &'static str) -> Result<T, ConfigError>
where
    T: std::str::FromStr,
    T::Err: std::error::Error + Send + Sync + 'static,
{
    let raw = env::var(var)
        .ok()
        .filter(|raw| !raw.trim().is_empty())
        .ok_or(ConfigError::Missing(var))?;
    raw.trim()
        .parse::<T>()
        .map_err(|e| ConfigError::InvalidValue {
            var,
            source: Box::new(e),
        })
}

/// Read a required directory path, resolve it against `server/`, and canonicalize it.
fn parse_dir_env(var: &'static str) -> Result<PathBuf, ConfigError> {
    let path = Path::new(MANIFEST_DIR).join(parse_env::<PathBuf>(var)?);
    let canonical = path.canonicalize().map_err(|e| ConfigError::InvalidValue {
        var,
        source: Box::new(e),
    })?;
    if !canonical.is_dir() {
        return Err(ConfigError::NotADirectory {
            var,
            path: canonical,
        });
    }

    Ok(canonical)
}

/// Like [`parse_dir_env`], but creates the directory first.
fn parse_created_dir_env(var: &'static str) -> Result<PathBuf, ConfigError> {
    let path = Path::new(MANIFEST_DIR).join(parse_env::<PathBuf>(var)?);
    std::fs::create_dir_all(&path).map_err(|e| ConfigError::InvalidValue {
        var,
        source: Box::new(e),
    })?;
    parse_dir_env(var)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_an_absolute_prefix_and_drops_a_trailing_slash() {
        assert_eq!(api_prefix("/api").unwrap(), "/api");
        assert_eq!(api_prefix("/api/").unwrap(), "/api");
        assert_eq!(api_prefix("/").unwrap(), "/");
    }

    #[test]
    fn rejects_a_prefix_that_is_not_an_absolute_path() {
        assert!(api_prefix("api").is_err());
        assert!(api_prefix("").is_err());
        assert!(api_prefix("/api;").is_err());
    }

    #[test]
    fn a_public_url_is_an_origin() {
        assert_eq!(
            public_url("https://nas.example.com/").unwrap(),
            "https://nas.example.com"
        );
        assert_eq!(
            public_url("http://localhost:5173").unwrap(),
            "http://localhost:5173"
        );
        for raw in [
            "nas.example.com",
            "https://",
            "ftp://a.b",
            "https://a.b/api",
            "https://a.b?c",
        ] {
            assert!(public_url(raw).is_err(), "{raw}");
        }
    }

    #[test]
    fn accepts_32_bytes_of_standard_base64() {
        let key = secret_key("KEY", "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=").unwrap();
        assert_eq!(key.as_bytes().len(), 32);
    }

    #[test]
    fn rejects_a_secret_key_of_the_wrong_length() {
        assert!(secret_key("KEY", "YQ==").is_err());
        assert!(secret_key("KEY", "not base64").is_err());
    }
}
