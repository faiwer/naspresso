//! `user.naspresso.file`: the mime type, and image header data, from an earlier read.

use std::{
    ffi::{CString, OsStr},
    io,
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use media::{Geo, Hdr, ImageMetadata, TakenAt};

const NAME: &[u8] = b"user.naspresso.file\0";
const VERSION: u8 = 4;

const HAS_IMAGE: u8 = 1;
const ANIMATED: u8 = 1 << 1;
const HDR_SHIFT: u8 = 2;
const HDR_MASK: u8 = 0b111 << HDR_SHIFT;
/// Bits that are zero for now.
const RESERVED: u8 = !(HAS_IMAGE | ANIMATED | HDR_MASK);

/// The types that can have image data, by format code. The codes are
/// persisted, so never renumber them.
const FORMATS: [(u8, &str); 10] = [
    (0, "image/jpeg"),
    (1, "image/png"),
    (2, "image/avif"),
    (3, "image/heif"),
    (4, "image/heic"),
    (5, "image/jxl"),
    (6, "image/gif"),
    (7, "image/webp"),
    (8, "image/bmp"),
    (9, "image/tiff"),
];

/// Sealed `.npe` record, after the clear version byte: [`NPE_CHECK`], the body
/// and random padding. The length is the same for every file, to hide whether
/// it's an image, and stays below the 56 bytes ext4 keeps in the inode.
const NPE_BODY: usize = 54;
/// Opens the sealed record. The cipher isn't authenticated, so a wrong name or
/// key gives random bytes, and those don't match.
const NPE_CHECK: [u8; 4] = [0; 4];
const NPE_MIME_CAP: usize = 24;
const OCTET_STREAM: &str = "application/octet-stream";

/// What an earlier listing stored on the file.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Cached {
    pub mime: String,
    pub image: Option<ImageMetadata>,
}

/// One attribute to write after the listing response has been returned.
pub(crate) struct Pending {
    pub path: PathBuf,
    pub bytes: Vec<u8>,
}

/// The stored record when it is the current version and was captured at or after `modified`.
pub(crate) fn load(path: &Path, modified: SystemTime) -> Option<Cached> {
    decode(&read_attr(path)?, modified)
}

/// Bytes captured at `stored_at`. `None` when `mime` is empty or longer than 255
/// bytes, or when it has no format code and `image` is set.
pub(crate) fn encode(
    mime: &str,
    image: Option<ImageMetadata>,
    stored_at: SystemTime,
) -> Option<Vec<u8>> {
    let mut bytes = vec![VERSION];
    encode_body(&mut bytes, mime, image, stored_at)?;
    Some(bytes)
}

/// The sealed record on an `.npe` file. `decrypted_file_name` is the cipher tweak.
pub(crate) fn load_npe(
    path: &Path,
    modified: SystemTime,
    key: &[u8; 32],
    decrypted_file_name: &str,
) -> Option<Cached> {
    open_sealed(&read_attr(path)?, modified, key, decrypted_file_name)
}

/// A sealed record for an `.npe` file, captured now. A mime longer than [`NPE_MIME_CAP`]
/// is stored as [`OCTET_STREAM`].
pub(crate) fn pending_npe(
    npe_file_path: &Path,
    mime: &str,
    image: Option<ImageMetadata>,
    key: &[u8; 32],
    decrypted_file_name: &str,
) -> Option<Pending> {
    let stored_at = SystemTime::now();
    Some(Pending {
        path: npe_file_path.to_owned(),
        bytes: seal_record(mime, image, stored_at, key, decrypted_file_name)?,
    })
}

fn cap_mime(mime: &str) -> &str {
    if mime.len() > NPE_MIME_CAP {
        OCTET_STREAM
    } else {
        mime
    }
}

/// A record for `path`, captured now. `None` when it would be older than `modified`
/// or the mime type cannot be stored.
pub(crate) fn pending(
    path: &Path,
    mime: &str,
    image: Option<ImageMetadata>,
    modified: SystemTime,
) -> Option<Pending> {
    let stored_at = SystemTime::now();
    if stored_at < modified {
        return None;
    }
    Some(Pending {
        path: path.to_owned(),
        bytes: encode(mime, image, stored_at)?,
    })
}

/// Writes each record. A failure is logged; the listing already returned the data.
pub(crate) fn write_records(pending: Vec<Pending>) {
    for record in pending {
        if let Err(error) = store(&record.path, &record.bytes) {
            tracing::debug!(
                error = %error,
                path = %record.path.display(),
                "can't store file metadata"
            );
        }
    }
}

fn seal_record(
    mime: &str,
    image: Option<ImageMetadata>,
    stored_at: SystemTime,
    key: &[u8; 32],
    decrypted_file_name: &str,
) -> Option<Vec<u8>> {
    let mut plain = NPE_CHECK.to_vec();
    encode_body(&mut plain, cap_mime(mime), image, stored_at)?;

    let padding_at = plain.len();
    plain.resize(NPE_BODY, 0);
    getrandom::fill(&mut plain[padding_at..]).ok()?;

    let cipher = ::crypto::seal_xattr(key, decrypted_file_name.as_bytes(), &plain);
    let mut bytes = Vec::with_capacity(1 + NPE_BODY);
    bytes.push(VERSION);
    bytes.extend_from_slice(&cipher);
    Some(bytes)
}

fn open_sealed(
    bytes: &[u8],
    modified: SystemTime,
    key: &[u8; 32],
    decrypted_file_name: &str,
) -> Option<Cached> {
    if bytes.len() != 1 + NPE_BODY || bytes[0] != VERSION {
        return None;
    }
    let plain = ::crypto::open_xattr(key, decrypted_file_name.as_bytes(), &bytes[1..]);
    let mut rest = plain.strip_prefix(&NPE_CHECK)?;
    // What's left after the body is padding.
    decode_body(&mut rest, modified)
}

/// Appends the flags, the time, and either the image data or the mime string.
fn encode_body(
    bytes: &mut Vec<u8>,
    mime: &str,
    image: Option<ImageMetadata>,
    stored_at: SystemTime,
) -> Option<()> {
    // Rounded down: rounding up could hide an edit made in the same second.
    let stored_at = stored_at.duration_since(UNIX_EPOCH).ok()?.as_secs();
    let stored_at = u32::try_from(stored_at).ok()?.to_le_bytes();

    let Some(image) = image else {
        let mime_len = u8::try_from(mime.len()).ok().filter(|len| *len > 0)?;
        bytes.push(0);
        bytes.extend(stored_at);
        bytes.push(mime_len);
        bytes.extend(mime.as_bytes());
        return Some(());
    };

    let (format, _) = FORMATS.iter().find(|(_, known)| *known == mime)?;
    let animated = if image.animated { ANIMATED } else { 0 };
    bytes.push(HAS_IMAGE | animated | (u8::from(image.hdr) << HDR_SHIFT));
    bytes.extend(stored_at);
    bytes.push(*format);
    bytes.extend(image.width.to_le_bytes());
    bytes.extend(image.height.to_le_bytes());
    bytes.extend(image.geo.to_bytes());
    bytes.extend(image.taken_at.map_or(0, TakenAt::seconds).to_le_bytes());
    Some(())
}

/// Inverts [`encode_body`], leaving in `rest` what follows the body.
fn decode_body(rest: &mut &[u8], modified: SystemTime) -> Option<Cached> {
    let flags = take_u8(rest)?;
    if flags & RESERVED != 0 {
        return None;
    }
    // `modified` keeps its full precision, for the reason in `encode_body`.
    let stored_at = UNIX_EPOCH + Duration::from_secs(take_u32(rest)?.into());
    if stored_at < modified {
        return None;
    }

    if flags & HAS_IMAGE == 0 {
        if flags != 0 {
            return None;
        }
        let mime_len = usize::from(take_u8(rest)?);
        let mime = std::str::from_utf8(take(rest, mime_len)?).ok()?;
        return (!mime.is_empty()).then(|| Cached {
            mime: mime.to_owned(),
            image: None,
        });
    }

    let format = take_u8(rest)?;
    let (_, mime) = FORMATS.iter().find(|(code, _)| *code == format)?;
    Some(Cached {
        mime: (*mime).to_owned(),
        image: Some(ImageMetadata {
            width: take_u32(rest)?,
            height: take_u32(rest)?,
            hdr: Hdr::try_from((flags & HDR_MASK) >> HDR_SHIFT).ok()?,
            animated: flags & ANIMATED != 0,
            geo: Geo::from_bytes(take(rest, Geo::PACKED_LEN)?.try_into().ok()?),
            taken_at: TakenAt::from_seconds(take_u32(rest)?),
        }),
    })
}

fn decode(bytes: &[u8], modified: SystemTime) -> Option<Cached> {
    let mut rest = bytes;
    if take_u8(&mut rest)? != VERSION {
        return None;
    }
    let cached = decode_body(&mut rest, modified)?;
    rest.is_empty().then_some(cached)
}

fn take<'a>(rest: &mut &'a [u8], n: usize) -> Option<&'a [u8]> {
    let (head, tail) = rest.split_at_checked(n)?;
    *rest = tail;
    Some(head)
}

fn take_u8(rest: &mut &[u8]) -> Option<u8> {
    let (head, tail) = rest.split_first()?;
    *rest = tail;
    Some(*head)
}

fn take_u32(rest: &mut &[u8]) -> Option<u32> {
    Some(u32::from_le_bytes(take(rest, 4)?.try_into().ok()?))
}

fn c_path(path: &Path) -> Option<CString> {
    use std::os::unix::ffi::OsStrExt;
    CString::new(OsStr::as_bytes(path.as_os_str())).ok()
}

#[cfg(unix)]
fn read_attr(path: &Path) -> Option<Vec<u8>> {
    let path = c_path(path)?;
    let mut buf = [0u8; 256];
    let read = get_attr(path.as_ptr(), buf.as_mut_ptr(), buf.len());
    if read < 0 {
        let error = io::Error::last_os_error();
        if !is_absent(&error) {
            tracing::debug!(error = %error, "can't read file metadata");
        }
        return None;
    }
    Some(buf[..usize::try_from(read).ok()?].to_vec())
}

#[cfg(not(unix))]
fn read_attr(_path: &Path) -> Option<Vec<u8>> {
    None
}

#[cfg(unix)]
fn store(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let path = c_path(path).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "path"))?;
    let rc = set_attr(path.as_ptr(), bytes.as_ptr(), bytes.len());
    if rc == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}

#[cfg(not(unix))]
fn store(_path: &Path, _bytes: &[u8]) -> io::Result<()> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "extended attributes",
    ))
}

#[cfg(target_os = "linux")]
fn get_attr(path: *const libc::c_char, buf: *mut u8, len: usize) -> isize {
    // SAFETY: `path` and the attribute name are nul-terminated. `buf` holds `len` writable bytes.
    unsafe { libc::lgetxattr(path, NAME.as_ptr().cast(), buf.cast(), len) }
}

#[cfg(target_os = "linux")]
fn set_attr(path: *const libc::c_char, bytes: *const u8, len: usize) -> i32 {
    // SAFETY: `path` and the attribute name are nul-terminated. `bytes` holds `len` readable bytes.
    unsafe { libc::lsetxattr(path, NAME.as_ptr().cast(), bytes.cast(), len, 0) }
}

#[cfg(target_os = "macos")]
fn get_attr(path: *const libc::c_char, buf: *mut u8, len: usize) -> isize {
    // SAFETY: `path` and the attribute name are nul-terminated. `buf` holds `len` writable bytes.
    unsafe {
        libc::getxattr(
            path,
            NAME.as_ptr().cast(),
            buf.cast(),
            len,
            0,
            libc::XATTR_NOFOLLOW,
        )
    }
}

#[cfg(target_os = "macos")]
fn set_attr(path: *const libc::c_char, bytes: *const u8, len: usize) -> i32 {
    // SAFETY: `path` and the attribute name are nul-terminated. `bytes` holds `len` readable bytes.
    unsafe {
        libc::setxattr(
            path,
            NAME.as_ptr().cast(),
            bytes.cast(),
            len,
            0,
            libc::XATTR_NOFOLLOW,
        )
    }
}

#[cfg(all(unix, not(any(target_os = "linux", target_os = "macos"))))]
fn get_attr(path: *const libc::c_char, buf: *mut u8, len: usize) -> isize {
    let _ = (path, buf, len);
    -1
}

#[cfg(all(unix, not(any(target_os = "linux", target_os = "macos"))))]
fn set_attr(path: *const libc::c_char, bytes: *const u8, len: usize) -> i32 {
    let _ = (path, bytes, len);
    -1
}

fn is_absent(error: &io::Error) -> bool {
    let Some(code) = error.raw_os_error() else {
        return false;
    };
    #[cfg(target_os = "linux")]
    return code == libc::ENODATA || code == libc::EOPNOTSUPP;
    #[cfg(target_os = "macos")]
    return code == libc::ENOATTR || code == libc::ENOTSUP;
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    {
        let _ = code;
        false
    }
}

#[cfg(test)]
mod tests {
    use media::GeoPoint;

    use super::*;

    const NAMES: [u8; 32] = [0x11; 32];

    fn at(secs: u64) -> SystemTime {
        UNIX_EPOCH + Duration::from_secs(secs)
    }

    fn full_image() -> ImageMetadata {
        ImageMetadata {
            width: u32::MAX,
            height: 5,
            hdr: Hdr::Fake,
            animated: true,
            geo: Geo::At(GeoPoint::from_degrees(48.8584, 2.2945).unwrap()),
            taken_at: Some(TakenAt::from_exif(b"2024:05:01 12:30:00").unwrap()),
        }
    }

    fn cached(mime: &str, image: Option<ImageMetadata>) -> Option<Cached> {
        Some(Cached {
            mime: mime.to_owned(),
            image,
        })
    }

    fn assert_round_trip(mime: &str, image: Option<ImageMetadata>) {
        let bytes = encode(mime, image, at(50)).unwrap();
        assert_eq!(decode(&bytes, at(50)), cached(mime, image));
        let sealed = seal_record(mime, image, at(50), &NAMES, "a").unwrap();
        assert_eq!(
            open_sealed(&sealed, at(50), &NAMES, "a"),
            cached(mime, image)
        );
    }

    #[test]
    fn round_trips_every_format_and_a_string() {
        for (_, mime) in FORMATS {
            assert_round_trip(mime, Some(full_image()));
            // An image whose headers couldn't be read.
            assert_round_trip(mime, None);
        }
        assert_round_trip("text/plain", None);
    }

    #[test]
    fn round_trips_every_hdr_kind_with_and_without_animation() {
        for hdr in [
            Hdr::None,
            Hdr::Unknown,
            Hdr::GainMap,
            Hdr::Pq,
            Hdr::Hlg,
            Hdr::Fake,
        ] {
            for animated in [false, true] {
                let image = ImageMetadata {
                    hdr,
                    animated,
                    ..full_image()
                };
                assert_round_trip("image/avif", Some(image));
            }
        }
    }

    #[test]
    fn round_trips_a_missing_position_and_date() {
        for geo in [Geo::None, Geo::Unknown] {
            let image = ImageMetadata {
                geo,
                taken_at: None,
                ..full_image()
            };
            assert_round_trip("image/jpeg", Some(image));
        }
    }

    #[test]
    fn an_image_takes_the_version_and_24_bytes() {
        let bytes = encode("image/jpeg", Some(full_image()), at(50)).unwrap();
        assert_eq!(bytes.len(), 1 + 24);
    }

    #[test]
    fn a_record_is_fresh_only_from_the_second_after_the_save() {
        let saved = at(50) + Duration::from_millis(300);
        let same_second = encode("text/plain", None, at(50) + Duration::from_millis(900)).unwrap();
        assert_eq!(decode(&same_second, saved), None);
        let next_second = encode("text/plain", None, at(51)).unwrap();
        assert_eq!(decode(&next_second, saved), cached("text/plain", None));
    }

    #[test]
    fn an_image_without_a_format_code_is_not_stored() {
        assert_eq!(encode("image/x-new", Some(full_image()), at(50)), None);
        assert_eq!(encode("", None, at(50)), None);
    }

    #[test]
    fn a_wrong_version_length_or_mime_is_a_miss() {
        let bytes = encode("text/plain", None, at(50)).unwrap();
        for version in [3, VERSION + 1] {
            let mut other = bytes.clone();
            other[0] = version;
            assert_eq!(decode(&other, at(1)), None);
        }

        let mut long = bytes.clone();
        long.push(0);
        assert_eq!(decode(&long, at(1)), None);
        assert_eq!(decode(&bytes[..bytes.len() - 1], at(1)), None);

        let mut not_utf8 = bytes;
        *not_utf8.last_mut().unwrap() = 0xff;
        assert_eq!(decode(&not_utf8, at(1)), None);
    }

    #[test]
    fn unknown_flags_hdr_kinds_and_formats_are_misses() {
        const FLAGS: usize = 1;
        const FORMAT: usize = 6;
        let image = encode("image/jpeg", Some(full_image()), at(50)).unwrap();
        let text = encode("text/plain", None, at(50)).unwrap();
        let with = |bytes: &[u8], index: usize, value: u8| {
            let mut bytes = bytes.to_vec();
            bytes[index] = value;
            decode(&bytes, at(1))
        };

        for reserved in [1 << 5, 1 << 6, 1 << 7] {
            assert_eq!(with(&image, FLAGS, HAS_IMAGE | reserved), None);
            assert_eq!(with(&text, FLAGS, reserved), None);
        }
        for hdr in [6, 7] {
            assert_eq!(with(&image, FLAGS, HAS_IMAGE | (hdr << HDR_SHIFT)), None);
        }
        assert_eq!(with(&image, FORMAT, 10), None);
        // These describe an image, and there is none.
        for flags in [ANIMATED, 1 << HDR_SHIFT] {
            assert_eq!(with(&text, FLAGS, flags), None);
        }
    }

    #[test]
    fn sealed_records_have_one_length_that_fits_the_inode() {
        let seal = |mime: &str, image| seal_record(mime, image, at(50), &NAMES, "a.jpg").unwrap();
        let picture = seal("image/jpeg", Some(full_image()));
        let text = seal("text/plain", None);
        let longest = seal(&"m".repeat(NPE_MIME_CAP), None);
        for record in [&picture, &text, &longest] {
            assert_eq!(record.len(), 1 + NPE_BODY);
            assert!(record.len() < 56);
            assert_eq!(record[0], VERSION);
        }
        assert_ne!(text, seal("text/plain", None));
        assert_eq!(open_sealed(&picture, at(51), &NAMES, "a.jpg"), None);
    }

    #[test]
    fn a_sealed_record_opens_only_with_its_name_and_key() {
        let image = Some(full_image());
        let sealed = seal_record("image/jpeg", image, at(50), &NAMES, "a.jpg").unwrap();
        assert_eq!(open_sealed(&sealed, at(1), &NAMES, "b.jpg"), None);
        assert_eq!(open_sealed(&sealed, at(1), &[0x22; 32], "a.jpg"), None);
    }

    #[test]
    fn a_sealed_record_needs_every_check_byte() {
        for broken in 0..NPE_CHECK.len() {
            let mut plain = NPE_CHECK.to_vec();
            encode_body(&mut plain, "image/jpeg", Some(full_image()), at(50)).unwrap();
            plain.resize(NPE_BODY, 0);
            plain[broken] = 1;
            let mut sealed = vec![VERSION];
            sealed.extend(::crypto::seal_xattr(&NAMES, b"a.jpg", &plain));
            assert_eq!(open_sealed(&sealed, at(1), &NAMES, "a.jpg"), None);
        }
    }

    #[test]
    fn a_mime_past_the_cap_is_stored_as_octet_stream() {
        let long = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
        let bytes = seal_record(long, None, at(50), &NAMES, "deck.pptx").unwrap();
        assert_eq!(
            open_sealed(&bytes, at(1), &NAMES, "deck.pptx"),
            cached(OCTET_STREAM, None)
        );
    }
}
