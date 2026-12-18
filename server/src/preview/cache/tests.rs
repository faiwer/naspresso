use std::{
    io::{BufReader, Cursor},
    num::NonZeroUsize,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use media::preview::{PreviewSize, Rendered};

use super::super::bundle;
use super::sealed::{decrypt_payload, encode_sealed};
use super::*;
use crate::cancel::Cancel;

const FINGERPRINT: &str = "0123456789abcdef";
/// A 1×1 red PNG.
const PNG: &str = "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc0000003010100c9fe92ef0000000049454e44ae426082";

fn contents_key(contents: u8) -> ::crypto::Key {
    ::crypto::Key {
        names: [1; 32],
        contents: [contents; 32],
    }
}

#[test]
fn an_encrypted_bundle_roundtrips_one_size() {
    let key = contents_key(2);
    let rendered = Rendered::new(vec![
        (PreviewSize::S512, b"large".to_vec()),
        (PreviewSize::S256, b"mid".to_vec()),
        (PreviewSize::S128, b"s".to_vec()),
    ]);
    let bytes = encode_sealed(FINGERPRINT, &rendered, &key).unwrap();
    assert_eq!(&bytes[..4], b"NSPM");

    let mid = bundle::read_avif(&bytes, FINGERPRINT, PreviewSize::S256).unwrap();
    assert_ne!(mid, b"mid");
    assert_eq!(decrypt_payload(&key, &mid).unwrap(), b"mid");
    let large = bundle::read_avif(&bytes, FINGERPRINT, PreviewSize::S512).unwrap();
    assert_eq!(decrypt_payload(&key, &large).unwrap(), b"large");
    assert!(decrypt_payload(&contents_key(9), &mid).is_none());
}

#[tokio::test]
async fn an_npe_preview_is_cached_encrypted() {
    assert_encrypted_cache_hit(PreviewSize::S128, "preview").await;
    assert_encrypted_cache_hit(PreviewSize::S1536, "preview-large/1536").await;
}

async fn assert_encrypted_cache_hit(size: PreviewSize, directory: &str) {
    let tmp = Temp::new();
    let storage = tmp.0.join("storage");
    let cache_root = tmp.0.join("cache");
    std::fs::create_dir_all(&storage).unwrap();

    let key = contents_key(4);
    let disk = ::crypto::encrypt_filename(&key, "dot.png").unwrap();
    let source = storage.join(&disk);
    let mut plain = Cursor::new(hex(PNG));
    let mut encrypted = Vec::new();
    ::crypto::encrypt_content(&key, &mut plain, &mut encrypted).unwrap();
    std::fs::write(&source, encrypted).unwrap();

    let cache = PreviewCache::new(
        storage,
        &cache_root,
        40.0,
        10,
        NonZeroUsize::new(1).unwrap(),
    );
    let cancel = Cancel::default();
    let open = OpenNpe {
        key: key.clone(),
        decrypted_name: "dot.png".to_owned(),
    };
    let first = cache
        .get(&source, FINGERPRINT, size, &cancel, Some(&open))
        .await
        .unwrap();
    let Preview::Fresh(avif) = first else {
        panic!("a rendered preview is bytes");
    };
    assert!(!avif.is_empty());

    let bundle = cache_root.join(directory).join(format!("{disk}.preview"));
    let stored = std::fs::read(&bundle).unwrap();
    assert_eq!(&stored[..4], b"NSPM");
    let sealed = bundle::read_avif(&stored, FINGERPRINT, size).unwrap();
    assert_ne!(sealed, avif);
    assert_eq!(decrypt_payload(&key, &sealed).unwrap(), avif);

    let second = cache
        .get(&source, FINGERPRINT, size, &cancel, Some(&open))
        .await
        .unwrap();
    let Preview::Fresh(again) = second else {
        panic!("a sealed cache hit is bytes");
    };
    assert_eq!(again, avif);
    assert_eq!(std::fs::read(&bundle).unwrap(), stored);

    let wrong_key = contents_key(9);
    let wrong_open = OpenNpe {
        key: wrong_key,
        decrypted_name: "dot.png".to_owned(),
    };
    let wrong = cache
        .get(&source, FINGERPRINT, size, &cancel, Some(&wrong_open))
        .await;
    let Err(wrong) = wrong else {
        panic!("a wrong key does not open the preview");
    };
    assert!(matches!(wrong, PreviewCacheError::Decrypt));
    assert_eq!(std::fs::read(&bundle).unwrap(), stored);
}

#[tokio::test]
async fn a_large_preview_has_one_entry_and_leaves_thumbnails_cold() {
    use tokio::io::AsyncReadExt;

    let tmp = Temp::new();
    let storage = tmp.0.join("storage");
    let root = tmp.0.join("cache");
    let source = storage.join("dot.png");
    std::fs::create_dir(&storage).unwrap();
    std::fs::write(&source, hex(PNG)).unwrap();
    let modified = source.metadata().unwrap().modified().unwrap();
    let cache = PreviewCache::new(storage, &root, 40.0, 10, NonZeroUsize::MIN);
    let cancel = Cancel::default();
    let size = PreviewSize::S2880;
    let bulk = root.join("preview-large");
    let path = bulk.join("2880/dot.png.preview");

    let first = cache
        .get(&source, FINGERPRINT, size, &cancel, None)
        .await
        .unwrap();
    let Preview::Fresh(avif) = first else {
        panic!("cold request did not render");
    };
    let stored = std::fs::read(&path).unwrap();
    assert_eq!(stored[5], 1);
    assert_eq!(bundle::read_avif(&stored, FINGERPRINT, size).unwrap(), avif);
    assert_eq!(std::fs::read_dir(&bulk).unwrap().count(), 1);
    assert!(!root.join("preview").exists());
    assert!(!cache.is_fresh(&source, modified));
    let mut reader = BufReader::new(Cursor::new(&avif));
    let image = media::probe_reader(std::path::Path::new("dot.avif"), &mut reader)
        .unwrap()
        .unwrap()
        .image
        .unwrap();
    assert_eq!((image.width, image.height), (1, 1));

    let second = cache
        .get(&source, FINGERPRINT, size, &cancel, None)
        .await
        .unwrap();
    let Preview::Cached(mut hit) = second else {
        panic!("repeat request did not hit");
    };
    let mut cached = Vec::new();
    hit.reader.read_to_end(&mut cached).await.unwrap();
    assert_eq!(cached, avif);

    let other = cache
        .get(&source, FINGERPRINT, PreviewSize::S1024, &cancel, None)
        .await
        .unwrap();
    assert!(matches!(other, Preview::Fresh(_)));
    assert!(bulk.join("1024/dot.png.preview").is_file());
    assert_eq!(std::fs::read(&path).unwrap(), stored);

    let new_fingerprint = "fedcba9876543210";
    let fresh = cache
        .get(&source, new_fingerprint, size, &cancel, None)
        .await
        .unwrap();
    assert!(matches!(fresh, Preview::Fresh(_)));
    let updated = std::fs::read(&path).unwrap();
    assert!(bundle::read_avif(&updated, FINGERPRINT, size).is_none());
    assert!(bundle::read_avif(&updated, new_fingerprint, size).is_some());
}

#[tokio::test]
async fn overlapping_large_misses_do_not_wait_for_thumbnails() {
    let tmp = Temp::new();
    let storage = tmp.0.join("storage");
    let root = tmp.0.join("cache");
    let source = storage.join("dot.png");
    std::fs::create_dir(&storage).unwrap();
    std::fs::write(&source, hex(PNG)).unwrap();
    let cache = PreviewCache::new(storage, &root, 40.0, 10, NonZeroUsize::MIN);
    let _slot = cache.hold_thumbnail_slot().await;
    let cancel = Cancel::default();
    let size = PreviewSize::S2048;
    let (a, b) = tokio::time::timeout(Duration::from_secs(5), async {
        tokio::join!(
            cache.get(&source, FINGERPRINT, size, &cancel, None),
            cache.get(&source, FINGERPRINT, size, &cancel, None),
        )
    })
    .await
    .expect("large renders should bypass the thumbnail semaphore");
    let (a, b) = (a.unwrap(), b.unwrap());
    assert!(matches!(a, Preview::Fresh(_)) || matches!(b, Preview::Fresh(_)));
    let folder = root.join("preview-large/2048");
    assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 1);
    let path = folder.join("dot.png.preview");
    let final_bytes = std::fs::read(&path).unwrap();
    assert!(
        !bundle::read_avif(&final_bytes, FINGERPRINT, size)
            .unwrap()
            .is_empty()
    );
    let (a, b) = tokio::join!(
        bundle::write_variant(&path, &final_bytes),
        bundle::write_variant(&path, &final_bytes),
    );
    a.unwrap();
    b.unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), final_bytes);
    assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 1);
}

#[tokio::test]
async fn a_small_npe_peeks_as_the_plaintext() {
    let tmp = Temp::new();
    let storage = tmp.0.join("storage");
    std::fs::create_dir_all(&storage).unwrap();

    let key = contents_key(4);
    let disk = ::crypto::encrypt_filename(&key, "dot.png").unwrap();
    let source = storage.join(&disk);
    let mut plain = Cursor::new(hex(PNG));
    let mut encrypted = Vec::new();
    ::crypto::encrypt_content(&key, &mut plain, &mut encrypted).unwrap();
    std::fs::write(&source, encrypted).unwrap();

    let cache = PreviewCache::new(
        storage,
        &tmp.0.join("cache"),
        40.0,
        10,
        NonZeroUsize::new(1).unwrap(),
    );
    let open = OpenNpe {
        key: key.clone(),
        decrypted_name: "dot.png".to_owned(),
    };
    let peeked = cache.peek(&source, 64, 64, Some(&open)).await.unwrap();
    assert!(matches!(peeked, Peeked::Original { mime: "image/png" }));

    let wrong = cache
        .peek(
            &source,
            64,
            64,
            Some(&OpenNpe {
                key: contents_key(9),
                decrypted_name: "dot.png".to_owned(),
            }),
        )
        .await;
    assert!(matches!(wrong, Err(PreviewCacheError::Decrypt)));
}

fn hex(text: &str) -> Vec<u8> {
    (0..text.len())
        .step_by(2)
        .map(|index| u8::from_str_radix(&text[index..index + 2], 16).unwrap())
        .collect()
}

struct Temp(PathBuf);

impl Temp {
    fn new() -> Self {
        // Two tests can start in the same nanosecond and then delete each other's files.
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let n = NEXT.fetch_add(1, Ordering::Relaxed);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path =
            std::env::temp_dir().join(format!("npe-preview-{}-{n}-{nanos}", std::process::id()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
