use axum::{
    body::Body,
    extract::{Path as UrlPath, State},
    http::HeaderMap,
    response::Response,
};
use crypto::ContentError;
use media::preview::require_box;
use tokio_util::io::ReaderStream;

use super::preview::{cache_control, open_if_npe};
use crate::{
    error::AppError,
    preview::Peeked,
    routes::{
        storage::cannot_decrypt,
        stream::{etag, not_modified, stream},
    },
    state::AppState,
    storage,
};

/// `GET /media/peek/800/600/a/b/c.jpg`: the image, streamed. The original
/// bytes when both requested sides are at least 85% of the upright image, or
/// when a side is above 4096. Otherwise an AVIF fitted inside that box.
/// Revalidates with `If-None-Match`. An `.npe` file is decrypted with the
/// vault cookie, and the browser may keep that response only as long as the
/// cookie.
pub async fn peek(
    State(state): State<AppState>,
    UrlPath((width, height, file)): UrlPath<(u32, u32, String)>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    require_box(width, height)?;
    let path = storage::resolve(&state.config.storage, &file).await?;
    let npe = open_if_npe(&file, &headers, state.config.npe_seal_key.as_bytes())?;
    let opened = storage::open_file(&path).await?;
    let tag = etag(&opened.fingerprint);
    let cache = cache_control(npe.is_some());
    if let Some(response) = not_modified(&headers, &tag, cache) {
        return Ok(response);
    }

    let peeked = state
        .previews
        .peek(&path, width, height, npe.as_ref())
        .await?;
    let size = opened.size;
    let file = opened.file;
    match peeked {
        Peeked::Original { mime } => {
            if let Some(open) = npe.as_ref() {
                let decoded = ::crypto::AsyncContentFile::open(&open.key, file)
                    .await
                    .map_err(content_error)?;
                let len = decoded.plaintext_len();
                Ok(stream(
                    Body::from_stream(ReaderStream::new(decoded)),
                    len,
                    mime,
                    tag,
                    cache,
                ))
            } else {
                Ok(stream(
                    Body::from_stream(ReaderStream::new(file)),
                    size,
                    mime,
                    tag,
                    cache,
                ))
            }
        }
        Peeked::Avif(avif) => {
            let len = avif.len() as u64;
            Ok(stream(Body::from(avif), len, "image/avif", tag, cache))
        }
    }
}

fn content_error(error: ContentError) -> AppError {
    match error {
        ContentError::Io(error) => AppError::Internal(error.into()),
        _ => cannot_decrypt(),
    }
}

#[cfg(test)]
mod tests {
    use media::preview::{PreviewError, require_box};

    use super::*;
    use crate::error::ClientErrorCode;

    #[test]
    fn a_zero_side_is_a_bad_request() {
        let error = AppError::from(require_box(0, 8).unwrap_err());
        assert!(matches!(
            error,
            AppError::BadRequest {
                code: ClientErrorCode::InvalidSize,
                ..
            }
        ));
    }

    #[test]
    fn an_animated_image_is_unsupported() {
        let error = AppError::from(PreviewError::Animated);
        assert!(matches!(error, AppError::UnsupportedMediaType(_)));
    }
}
