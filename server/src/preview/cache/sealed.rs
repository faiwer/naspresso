//! Read and write the encrypted payloads of an `.npe` preview bundle.

use std::{
    io::{self, Cursor},
    path::Path,
};

use crypto::ContentError;
use media::preview::{PreviewSize, Rendered};
use tokio::io::AsyncReadExt;

use super::super::bundle;

/// Each payload is ciphertext. The header and the size table stay plaintext.
pub(super) fn encode_sealed(
    fingerprint: &str,
    rendered: &Rendered,
    key: &::crypto::Key,
) -> io::Result<Vec<u8>> {
    let avifs = rendered
        .avifs()
        .map(|(size, avif)| Ok((size, encrypt_payload(key, avif)?)))
        .collect::<io::Result<Vec<_>>>()?;
    Ok(bundle::encode(fingerprint, &Rendered::new(avifs)))
}

pub(super) async fn read_encrypted(
    path: &Path,
    fingerprint: &str,
    size: PreviewSize,
    key: &::crypto::Key,
) -> io::Result<Option<Vec<u8>>> {
    let Some(mut bundled) = bundle::open(path, fingerprint, size).await? else {
        return Ok(None);
    };

    let mut encrypted = Vec::new();
    // It doesn't read the whole .preview file. `bundled.reader` is a
    // `file.take(size's chunk length)`, it's like a slice of the file.
    bundled.reader.read_to_end(&mut encrypted).await?;

    if encrypted.len() as u64 != bundled.len {
        tracing::debug!(path = %path.display(), "discarding a short preview cache");
        return Ok(None);
    }

    let Some(plain) = decrypt_payload(key, &encrypted) else {
        tracing::debug!(path = %path.display(), "discarding an unreadable preview cache");
        return Ok(None);
    };

    Ok(Some(plain))
}

fn encrypt_payload(key: &::crypto::Key, plain: &[u8]) -> io::Result<Vec<u8>> {
    let mut input = Cursor::new(plain);
    let mut encrypted = Vec::new();
    ::crypto::encrypt_content(key, &mut input, &mut encrypted).map_err(content_io_err)?;
    Ok(encrypted)
}

pub(super) fn decrypt_payload(key: &::crypto::Key, encrypted: &[u8]) -> Option<Vec<u8>> {
    let mut input = Cursor::new(encrypted);
    let mut plain = Vec::new();
    ::crypto::decrypt_content(key, &mut input, &mut plain).ok()?;
    Some(plain)
}

fn content_io_err(error: ContentError) -> io::Error {
    match error {
        ContentError::Io(error) => error,
        other => io::Error::other(other),
    }
}
