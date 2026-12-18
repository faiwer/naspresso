//! Classify and render a source file, decrypting an `.npe` when a key is given.

use std::{fs, io, path::Path};

use crypto::ContentError;
use media::preview::{
    Peek, PreviewError, PreviewSize, Rendered, classify_peek_file, classify_peek_reader,
    render_box_file, render_box_reader, render_reader,
};

use super::error::PreviewCacheError;

pub(super) fn classify_peek_at(
    path: &Path,
    width: u32,
    height: u32,
    npe: Option<(::crypto::Key, String)>,
) -> Result<Peek, PreviewCacheError> {
    if let Some((key, name)) = npe {
        let file = open_source(path)?;
        let reader = ::crypto::ContentFile::open(&key, file).map_err(sealed_err)?;
        classify_peek_reader(Path::new(&name), reader, width, height).map_err(sealed_io_err)
    } else {
        classify_peek_file(path, width, height).map_err(PreviewCacheError::from)
    }
}

pub(super) fn render_at(
    path: &Path,
    width: u32,
    height: u32,
    quality: f32,
    speed: u8,
    npe: Option<(::crypto::Key, String)>,
) -> Result<Vec<u8>, PreviewCacheError> {
    if let Some((key, name)) = npe {
        let file = open_source(path)?;
        let reader = ::crypto::ContentFile::open(&key, file).map_err(sealed_err)?;
        render_box_reader(Path::new(&name), reader, width, height, quality, speed)
            .map_err(sealed_io_err)
    } else {
        render_box_file(path, width, height, quality, speed).map_err(PreviewCacheError::from)
    }
}

pub(super) fn render_preview(
    path: &Path,
    size: PreviewSize,
    quality: f32,
    speed: u8,
    npe: Option<(::crypto::Key, String)>,
) -> Result<Rendered, PreviewCacheError> {
    if let Some((key, name)) = npe {
        let file = open_source(path)?;
        let reader = ::crypto::ContentFile::open(&key, file).map_err(sealed_err)?;
        render_reader(Path::new(&name), reader, size, quality, speed).map_err(sealed_io_err)
    } else {
        media::preview::render(path, size, quality, speed).map_err(PreviewCacheError::from)
    }
}

/// A regular file, without following a symlink that replaced it.
fn open_source(path: &Path) -> io::Result<fs::File> {
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let file = options.open(path)?;
    if !file.metadata()?.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "not a regular file",
        ));
    }
    Ok(file)
}

fn sealed_err(error: ContentError) -> PreviewCacheError {
    match error {
        ContentError::Io(error) => error.into(),
        other => {
            tracing::debug!(error = %other, "can't decrypt a preview source");
            PreviewCacheError::Decrypt
        }
    }
}

fn sealed_io_err(error: PreviewError) -> PreviewCacheError {
    match error {
        PreviewError::Io(error) if error.kind() == io::ErrorKind::InvalidData => {
            tracing::debug!(error = %error, "can't decrypt a preview source");
            PreviewCacheError::Decrypt
        }
        other => other.into(),
    }
}
