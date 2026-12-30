//! Files under the `STORAGE` root. Knows nothing about HTTP.

mod entities;
mod error;
mod list;
mod mime;
mod path;
mod read;
mod xattr;

pub use entities::{Dir, Entry, EntryKind, File};
pub use error::StorageError;
pub use list::{Encryption, EntryKey, list_dir, read_files};
pub(crate) use mime::{SNIFF_LEN, sniff_mime};
pub use path::{resolve, to_location};
pub use read::open_file;
pub(crate) use xattr::write_records;
