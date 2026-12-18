use std::path::Path;

use axum::{
    body::Body,
    extract::{Path as UrlPath, State},
    http::HeaderMap,
    response::Response,
};
use media::preview::PreviewSize;
use tokio_util::io::ReaderStream;

use crate::{
    cancel::Cancel,
    error::AppError,
    preview::{OpenNpe, Preview},
    routes::{
        crypto::COOKIE_MAX_AGE,
        storage::{cannot_decrypt, vault_key},
        stream::{CacheControl, etag, not_modified, stream},
    },
    state::AppState,
    storage,
};

/// `GET /media/preview/256/a/b/c.jpg`: an AVIF preview of the image whose
/// longest side is at most 128, 256, 512, 1024, 1536, 2048 or 2880.
/// Revalidates with `If-None-Match`.
/// An `.npe` file is decrypted with the vault cookie, and the browser may keep
/// that preview only as long as the cookie.
pub async fn preview(
    cancel: Cancel,
    State(state): State<AppState>,
    UrlPath((size, file)): UrlPath<(u32, String)>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let size = PreviewSize::try_from(size)?;
    let path = storage::resolve(&state.config.storage, &file).await?;
    let npe = open_if_npe(&file, &headers, state.config.npe_seal_key.as_bytes())?;
    let fingerprint = storage::open_file(&path).await?.fingerprint;
    let tag = etag(&fingerprint);
    let cache = cache_control(npe.is_some());
    if let Some(response) = not_modified(&headers, &tag, cache) {
        return Ok(response);
    }

    let preview = state
        .previews
        .get(&path, &fingerprint, size, &cancel, npe.as_ref())
        .await?;
    let (body, len) = match preview {
        Preview::Cached(avif) => (Body::from_stream(ReaderStream::new(avif.reader)), avif.len),
        Preview::Fresh(avif) => {
            let len = avif.len() as u64;
            (Body::from(avif), len)
        }
    };
    Ok(stream(body, len, "image/avif", tag, cache))
}

/// The vault key and decrypted name when `file` ends in `.npe`.
/// Any other file is `None`. A locked `.npe` is an error.
pub(super) fn open_if_npe(
    file: &str,
    headers: &HeaderMap,
    secret: &[u8; 32],
) -> Result<Option<OpenNpe>, AppError> {
    let Some(name) = Path::new(file).file_name().and_then(|name| name.to_str()) else {
        return Ok(None);
    };
    if !name.ends_with(::crypto::EXTENSION) {
        return Ok(None);
    }
    let key = vault_key(file, headers, secret)?;
    let decrypted_name = ::crypto::decrypt_filename(&key, name).map_err(|_| cannot_decrypt())?;
    Ok(Some(OpenNpe {
        key,
        decrypted_name,
    }))
}

pub(super) fn cache_control(npe: bool) -> CacheControl {
    if npe {
        CacheControl::Private {
            max_age: u64::try_from(COOKIE_MAX_AGE).unwrap_or(0),
        }
    } else {
        CacheControl::Revalidate
    }
}

#[cfg(test)]
mod tests {
    use std::{fs, num::NonZeroUsize, sync::Arc, time::SystemTime};

    use axum::{
        body::to_bytes,
        http::{HeaderMap, HeaderValue, StatusCode, header},
    };

    use super::*;
    use crate::{
        config::{Config, NpeSealKey},
        preview::PreviewCache,
    };

    #[tokio::test]
    async fn a_large_preview_revalidates_without_a_disk_entry() {
        let root = std::env::temp_dir().join(format!(
            "naspresso-preview-{:016x}",
            getrandom::u64().unwrap()
        ));
        fs::create_dir(&root).unwrap();
        let root = TestDir(root);
        let storage = root.0.join("storage");
        let cache = root.0.join("cache");
        fs::create_dir(&storage).unwrap();
        let source = storage.join("dot.bmp");
        fs::write(&source, bmp(255)).unwrap();
        let state = AppState {
            previews: Arc::new(PreviewCache::new(
                storage.clone(),
                &cache,
                40.0,
                10,
                NonZeroUsize::MIN,
            )),
            config: Arc::new(Config {
                host: "127.0.0.1".into(),
                port: 0,
                api_prefix: "/api".into(),
                npe_seal_key: NpeSealKey::for_test(),
                storage,
                cache: cache.clone(),
                preview_quality: 40.0,
                preview_speed: 10,
                preview_workers: NonZeroUsize::MIN,
            }),
        };
        let first = request_large(&state, HeaderMap::new()).await;
        assert_eq!(first.status(), StatusCode::OK);
        let tag = first.headers()[header::ETAG].clone();
        let entry = cache.join("preview-large/2048/dot.bmp.preview");
        fs::remove_file(&entry).unwrap();

        let mut conditional = HeaderMap::new();
        conditional.insert(header::IF_NONE_MATCH, tag.clone());
        let unchanged = request_large(&state, conditional.clone()).await;
        assert_eq!(unchanged.status(), StatusCode::NOT_MODIFIED);
        assert_eq!(unchanged.headers()[header::ETAG], tag);
        assert!(to_bytes(unchanged.into_body(), 0).await.unwrap().is_empty());
        assert!(!entry.exists());

        let replacement = root.0.join("replacement.bmp");
        fs::write(&replacement, bmp(32)).unwrap();
        fs::File::options()
            .write(true)
            .open(&replacement)
            .unwrap()
            .set_times(fs::FileTimes::new().set_modified(SystemTime::UNIX_EPOCH))
            .unwrap();
        fs::rename(replacement, source).unwrap();
        let changed = request_large(&state, conditional).await;
        assert_eq!(changed.status(), StatusCode::OK);
        assert_ne!(changed.headers()[header::ETAG], tag);
        assert_eq!(changed.headers()[header::CONTENT_TYPE], "image/avif");
        assert!(
            !to_bytes(changed.into_body(), 1024 * 1024)
                .await
                .unwrap()
                .is_empty()
        );
        assert!(entry.is_file());
    }

    async fn request_large(state: &AppState, headers: HeaderMap) -> Response {
        preview(
            Cancel::default(),
            State(state.clone()),
            UrlPath((2048, "dot.bmp".into())),
            headers,
        )
        .await
        .unwrap()
    }

    fn bmp(red: u8) -> Vec<u8> {
        let mut bytes = vec![0; 58];
        bytes[..2].copy_from_slice(b"BM");
        bytes[2..6].copy_from_slice(&58u32.to_le_bytes());
        bytes[10..14].copy_from_slice(&54u32.to_le_bytes());
        bytes[14..18].copy_from_slice(&40u32.to_le_bytes());
        bytes[18..22].copy_from_slice(&1u32.to_le_bytes());
        bytes[22..26].copy_from_slice(&1u32.to_le_bytes());
        bytes[26..28].copy_from_slice(&1u16.to_le_bytes());
        bytes[28..30].copy_from_slice(&24u16.to_le_bytes());
        bytes[56] = red;
        bytes
    }

    struct TestDir(std::path::PathBuf);

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_plain_file_needs_no_key() {
        assert!(
            open_if_npe("vault.nped/day.jpg", &HeaderMap::new(), &[7; 32])
                .unwrap()
                .is_none()
        );
    }

    #[test]
    fn an_npe_without_a_cookie_is_refused() {
        assert!(matches!(
            open_if_npe("photos/note.npe", &HeaderMap::new(), &[7; 32]),
            Err(AppError::BadRequest { message, .. }) if message == "cannot decrypt the file"
        ));
    }

    #[test]
    fn an_npe_cookie_yields_the_plain_name() {
        let secret = [9u8; 32];
        let key = ::crypto::Key {
            names: [3; 32],
            contents: [4; 32],
        };
        let disk = ::crypto::encrypt_filename(&key, "dot.png").unwrap();
        let file = format!("vault.nped/{disk}");
        let headers = cookie(&file, &secret, &key);

        let opened = open_if_npe(&file, &headers, &secret).unwrap().unwrap();
        assert_eq!(opened.decrypted_name, "dot.png");
        assert_eq!(opened.key.contents, key.contents);

        let wrong = format!("vault.nped/{disk}x.npe");
        assert!(matches!(
            open_if_npe(&wrong, &cookie(&file, &secret, &key), &secret),
            Err(AppError::BadRequest { .. })
        ));
    }

    #[test]
    fn an_npe_preview_is_private_for_the_cookie_lifetime() {
        let tag = etag("0123456789abcdef");
        let mut headers = HeaderMap::new();
        headers.insert(header::IF_NONE_MATCH, tag.clone());

        let locked = not_modified(&headers, &tag, cache_control(true)).unwrap();
        assert_eq!(
            locked.headers().get(header::CACHE_CONTROL).unwrap(),
            &format!("private, max-age={COOKIE_MAX_AGE}, must-revalidate")
        );
        assert_eq!(locked.headers().get(header::VARY).unwrap(), "Cookie");

        let plain = not_modified(&headers, &tag, cache_control(false)).unwrap();
        assert_eq!(
            plain.headers().get(header::CACHE_CONTROL).unwrap(),
            "no-cache"
        );
    }

    fn cookie(file: &str, secret: &[u8; 32], key: &::crypto::Key) -> HeaderMap {
        let vault = file.rsplit_once('/').map(|(dir, _)| dir).unwrap_or(file);
        let name = crate::crypto::encode_cookie_name(vault);
        let expired_at = chrono::DateTime::from_timestamp_millis(1_700_000_000_000).unwrap();
        let value = crate::crypto::seal(secret, key, expired_at).unwrap();
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            HeaderValue::from_str(&format!("{name}={value}")).unwrap(),
        );
        headers
    }
}
