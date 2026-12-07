use std::{
    collections::HashMap,
    fs, io,
    num::NonZeroUsize,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::SystemTime,
};

use media::preview::{Peek, PreviewSize, Rendered, render};
use tokio::sync::{OnceCell, Semaphore};

use super::super::bundle::{self, BundledAvif};
use super::{
    error::PreviewCacheError,
    render::{classify_peek_at, render_at, render_npe},
    sealed::{encode_sealed, read_encrypted},
};
use crate::cancel::Cancel;

/// A peek: the source file, or an AVIF fitted in the requested box.
pub enum Peeked {
    /// The source bytes, with this content type.
    Original { mime: &'static str },
    /// An AVIF fitted in the box. Nothing was written to the preview cache.
    Avif(Vec<u8>),
}

/// A preview, from the cache or just made.
pub enum Preview {
    Cached(BundledAvif),
    Fresh(Vec<u8>),
}

/// Bundle path and source fingerprint.
type RenderKey = (PathBuf, String);

/// Vault key and decrypted name for one `.npe` source.
pub struct OpenNpe {
    pub key: ::crypto::Key,
    pub decrypted_name: String,
}

/// Previews of files under `STORAGE`, made on demand and kept under `CACHE`
/// in a tree mirroring it: `a/b/c.jpg` is cached as `preview/a/b/c.jpg.preview`.
/// An `.npe` bundle keeps that layout; each size's AVIF is encrypted.
pub struct PreviewCache {
    storage: PathBuf,
    root: PathBuf,
    /// AVIF quality, `1..=100`.
    quality: f32,
    /// AVIF encoding speed, `1..=10`.
    speed: u8,
    /// One permit per render running at once; waiters are served in order.
    slots: Arc<Semaphore>,
    /// Renders in progress. Requests for the same source wait for one render
    /// instead of starting their own.
    rendering: Mutex<HashMap<RenderKey, Arc<OnceCell<Arc<Rendered>>>>>,
}

impl PreviewCache {
    pub fn new(
        storage: PathBuf,
        cache: &Path,
        quality: f32,
        speed: u8,
        workers: NonZeroUsize,
    ) -> Self {
        Self {
            storage,
            root: cache.join("preview"),
            quality,
            speed,
            slots: Arc::new(Semaphore::new(workers.get())),
            rendering: Mutex::default(),
        }
    }

    /// The original file, or an AVIF fitted in `width`×`height`. Nothing is
    /// cached. `npe` decrypts an `.npe` source. Runs immediately: the client
    /// is waiting on this image, unlike a list thumbnail.
    pub async fn peek(
        &self,
        source: &Path,
        width: u32,
        height: u32,
        npe: Option<&OpenNpe>,
    ) -> Result<Peeked, PreviewCacheError> {
        let path = source.to_path_buf();
        let key = get_npe_key(npe);
        let choice = tokio::task::spawn_blocking({
            let path = path.clone();
            let sealed = key.clone();
            move || classify_peek_at(&path, width, height, sealed)
        })
        .await
        .map_err(io::Error::other)??;
        if let Peek::Original { mime } = choice {
            return Ok(Peeked::Original { mime });
        }

        let (quality, speed) = (self.quality, self.speed);
        let avif = tokio::task::spawn_blocking(move || {
            render_at(&path, width, height, quality, speed, key)
        })
        .await
        .map_err(io::Error::other)??;
        Ok(Peeked::Avif(avif))
    }

    /// The `size` preview of `source`, a file under `STORAGE` whose current
    /// fingerprint is `fingerprint`. `npe` decrypts an `.npe` source and
    /// encrypts each cached AVIF with its content key. Gives up on `cancel`
    /// only while waiting for a render slot: a started render is finished and
    /// cached.
    pub async fn get(
        &self,
        source: &Path,
        fingerprint: &str,
        size: PreviewSize,
        cancel: &Cancel,
        npe: Option<&OpenNpe>,
    ) -> Result<Preview, PreviewCacheError> {
        let bundle_path = self.bundle_path(source)?;
        if let Some(hit) = open_cached(&bundle_path, fingerprint, size, npe).await? {
            return Ok(hit);
        }

        let rendered = self
            .render_once(source, bundle_path, fingerprint, cancel, npe)
            .await?;
        let avif = rendered
            .avif(size)
            .ok_or_else(|| io::Error::other("a size is missing from a render"))?;
        Ok(Preview::Fresh(avif.to_vec()))
    }

    /// Whether `source`, last modified at `modified`, has previews cached that
    /// are at least as new. Blocks on a `stat`.
    pub fn is_fresh(&self, source: &Path, modified: SystemTime) -> bool {
        self.bundle_path(source)
            .and_then(fs::metadata)
            .and_then(|meta| meta.modified())
            .is_ok_and(|cached| cached >= modified)
    }

    fn bundle_path(&self, source: &Path) -> io::Result<PathBuf> {
        let relative = source
            .strip_prefix(&self.storage)
            .map_err(|_| io::Error::other("preview source outside STORAGE"))?;
        Ok(bundle::with_suffix(&self.root.join(relative), ".preview"))
    }

    async fn render_once(
        &self,
        source: &Path,
        bundle_path: PathBuf,
        fingerprint: &str,
        cancel: &Cancel,
        npe: Option<&OpenNpe>,
    ) -> Result<Arc<Rendered>, PreviewCacheError> {
        let key = (bundle_path, fingerprint.to_owned());
        let cell = self
            .rendering
            .lock()
            .expect("rendering lock poisoned")
            .entry(key.clone())
            .or_default()
            .clone();

        // A cancelled waiter fails its own attempt only; the next one in line
        // tries again.
        let result = cell
            .get_or_try_init(|| self.render_and_store(source, &key.0, fingerprint, cancel, npe))
            .await
            .cloned();

        let mut rendering = self.rendering.lock().expect("rendering lock poisoned");
        if rendering
            .get(&key)
            .is_some_and(|current| Arc::ptr_eq(current, &cell))
        {
            rendering.remove(&key);
        }
        result
    }

    async fn render_and_store(
        &self,
        source: &Path,
        bundle_path: &Path,
        fingerprint: &str,
        cancel: &Cancel,
        npe: Option<&OpenNpe>,
    ) -> Result<Arc<Rendered>, PreviewCacheError> {
        let slot = cancel
            .until(Arc::clone(&self.slots).acquire_owned())
            .await?
            .expect("render slots are never closed");

        let (source, quality, speed) = (source.to_path_buf(), self.quality, self.speed);
        let sealed = npe.map(|open| (open.key.clone(), open.decrypted_name.to_owned()));
        let rendered =
            tokio::task::spawn_blocking(move || -> Result<Rendered, PreviewCacheError> {
                let _slot = slot;
                if let Some((key, decrypted_name)) = &sealed {
                    render_npe(&source, key, decrypted_name, quality, speed)
                } else {
                    render(&source, quality, speed).map_err(PreviewCacheError::from)
                }
            })
            .await
            .map_err(io::Error::other)??;

        let bytes = if let Some(open) = npe {
            encode_sealed(fingerprint, &rendered, &open.key)?
        } else {
            bundle::encode(fingerprint, &rendered)
        };
        if let Err(e) = bundle::write(bundle_path, &bytes).await {
            tracing::warn!(error = %e, path = %bundle_path.display(), "can't cache previews");
        }
        Ok(Arc::new(rendered))
    }
}

async fn open_cached(
    bundle_path: &Path,
    fingerprint: &str,
    size: PreviewSize,
    npe: Option<&OpenNpe>,
) -> io::Result<Option<Preview>> {
    if let Some(open) = npe {
        return Ok(read_encrypted(bundle_path, fingerprint, size, &open.key)
            .await?
            // It can't be read right from the file, since it's encrypted, so we
            // read it from the decrypted Vec<u8>.
            .map(Preview::Fresh));
    }
    Ok(bundle::open(bundle_path, fingerprint, size)
        .await?
        .map(Preview::Cached))
}

fn get_npe_key(npe: Option<&OpenNpe>) -> Option<(::crypto::Key, String)> {
    npe.map(|open| (open.key.clone(), open.decrypted_name.clone()))
}
