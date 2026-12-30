use std::{
    collections::HashMap,
    io,
    path::{Path, PathBuf},
    time::SystemTime,
};

use super::super::{Entry, EntryKind, StorageError, resolve, xattr::Pending};
use super::{entry, page::HasPreview, sort::SortKey};

/// Images picked by [`read_files`].
pub struct ReadFiles {
    pub entries: Vec<Entry>,
    /// Like [`super::ListPage::pending`].
    pub pending: Vec<Pending>,
}

/// Describes images from anywhere under `root`, given as `(location, name)`,
/// the way [`super::list_dir`] does and in the given order. Those that are gone
/// or aren't images anymore are skipped. `.npe` files aren't decrypted.
pub async fn read_files(
    root: &Path,
    files: Vec<(String, String)>,
    has_preview: impl Fn(&Path, SystemTime) -> bool + Send + 'static,
) -> Result<ReadFiles, StorageError> {
    let mut dirs = HashMap::new();
    for (location, _) in &files {
        if dirs.contains_key(location) {
            continue;
        }
        let dir = match resolve(root, location).await {
            Ok(dir) => Some(dir),
            Err(StorageError::NotFound) => None,
            Err(e) => return Err(e),
        };
        dirs.insert(location.clone(), dir);
    }

    tokio::task::spawn_blocking(move || read_files_blocking(&dirs, files, &has_preview))
        .await
        .map_err(|e| StorageError::Io(io::Error::other(e)))?
}

/// `dirs` has every location, with `None` for a directory that's gone.
fn read_files_blocking(
    dirs: &HashMap<String, Option<PathBuf>>,
    files: Vec<(String, String)>,
    has_preview: &HasPreview,
) -> Result<ReadFiles, StorageError> {
    let mut entries = Vec::with_capacity(files.len());
    let mut pending = Vec::new();
    for (location, name) in files {
        let Some(Some(dir)) = dirs.get(&location) else {
            // The inner `None` is a directory that's indexed but gone from the disk.
            continue;
        };

        let key = SortKey::new(EntryKind::File, name.clone(), name, false);
        let Some((entry, record)) = entry::read_entry(dir, &location, &key, has_preview, None)?
        else {
            continue; // The file is gone or weird (e.g. a symlink).
        };

        pending.extend(record);
        if matches!(&entry, Entry::File(file) if file.image.is_some()) {
            entries.push(entry);
        }
    }
    Ok(ReadFiles { entries, pending })
}
