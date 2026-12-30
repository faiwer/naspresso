# Storage

`STORAGE` is the directory the server serves. `CACHE` holds files derived from it. Nothing under `CACHE` is a user file.

## `GET /storage/ls`

`GET /storage/ls?path=/a/b/c&limit=30&cursor=…` returns one page of that directory.

```json
{
  "items": [],
  "next_cursor": null,
  "total": 0
}
```

`path` is inside `STORAGE`. It defaults to the root. `limit` defaults to 30 and must be from 1 to 100. `total` counts every listable name in the directory, not just this page. `next_cursor` is `null` on the last page. Pass it back as `cursor` to get the next page.

Each item is either a directory or a file. `kind` is `dir` or `file`.

```json
{ "kind": "dir", "name": "photos", "location": "/a/b/c", "modified_at": 1710000000000, "created_at": null }
```

```json
{
  "kind": "file",
  "name": "img.jpg",
  "location": "/a/b/c",
  "modified_at": 1710000000000,
  "created_at": 1710000000000,
  "size": 12345,
  "mime": "image/jpeg",
  "image": { "width": 4032, "height": 3024, "hdr": "none", "animated": false, "geo": { "lat": 48.85837, "lng": 2.29448, "country": "FR" }, "taken_at": "2024-05-01T12:30:00" },
  "has_preview": true
}
```

`location` is the path of the directory the item is in, inside `STORAGE`. For a directory that is its parent, not its own path. It is `/` at the top of `STORAGE`, and otherwise has a leading slash and no trailing one. Its names are the ones on disk.

`modified_at` and `created_at` are Unix milliseconds. `created_at` is `null` when the filesystem has no birth time. `size` is bytes. `image` is present only when the file's headers were read as an image: upright pixel size, how it carries HDR (`none`, `unknown`, `gain_map`, `pq`, `hlg`, `fake`), whether it has frames, and where and when it was taken. `geo` is the position from EXIF in degrees, `none` without one, or `unknown` when the file has EXIF that is too costly to read in a listing. Its `country` is a two-letter code looked up from the position on every listing, not cached, and `null` outside any country. `taken_at` is the EXIF capture date (`DateTimeOriginal`) in the camera's local time, without a time zone. It is `null` when it is missing, malformed, outside 1950 to 2086, or too costly to read. `has_preview` is true when that image data is present and a preview bundle for this version of the file is already on disk, so asking for a thumbnail will not wait on a render.

### What gets listed

The directory is read once. Symlinks, special files, names that are not UTF-8, and the OS metadata files `.DS_Store`, `.apdisk`, and `Thumbs.db` are dropped. Directories come first, then files. Within a kind, names are ordered case-insensitively, and an exact name breaks a tie (`a` before `A`).

Only the names that fall on this page are `stat`ed. The rest of the directory stays names. A name that disappears between the read and the `stat` is skipped.

The cursor is the kind and name of the last item on the page, so the next page starts after it. The cursor does not have to point at a name that still exists.

### Where `mime` and `image` come from

A known non-image extension is typed from the extension table. The file is not opened. An `.npe` file is `naspresso/npe`. When a file is sniffed, a header of `NSPE` is that same type.

An image extension is probed from its headers. That probe supplies both `mime` and `image`. `image` is possible for JPEG, PNG, AVIF, HEIF, HEIC, JPEG XL, GIF, WebP, BMP and TIFF. For any other type, or when the headers cannot be read, `mime` is kept and `image` is `null`.

A file with no known extension is `application/octet-stream` when it is empty or larger than 512 KiB. Otherwise the first 4 KiB are sniffed: magic bytes win, and a file that looks like text becomes `text/plain`.

Image probes and those sniffs are remembered on the file as the extended attribute `user.naspresso.file`. A later listing reads the attribute before opening. It trusts the record only when the record's version is supported and the time it was captured is at least the file's modification time, so a save replaces a stale record. The attribute is written after the JSON has been returned. A listing does not wait on that write. Files that were not opened are not written.

The captured time is the clock time of the read, not the file's own modification time. Writing the attribute changes the file's ctime only, so it does not invalidate this record or the preview fingerprint below. The captured time is stored in whole seconds, rounded down, and compared with the full modification time. A file listed in the same second it was saved is therefore probed again by the next listing.

The record is a version byte, 4, and a body. Numbers are little-endian.

```text
image:   flags: u8 | captured: u32 | format: u8 | width: u32 | height: u32 | geo: 6 bytes | taken: u32
string:  flags: u8 | captured: u32 | length: u8 | mime
```

`flags` has bit 0 for an image, bit 1 for an animated one, and bits 2 to 4 for the HDR kind. The other bits are zero. `captured` counts seconds from 1970, `taken` from 1950, where 0 is no date. An unknown flag, HDR kind or format is a record that is not trusted.

On an `.npe` file in an unlocked folder the body is encrypted, with the decrypted name as the tweak. Four zero bytes come before it and random bytes after it, up to 54 bytes. The zeros show that the name and the key were right. The fixed length hides whether the file is an image.

## Preview bundles

A preview is an AVIF whose longest side is capped by the requested size. Supported sizes are 128, 256, 512, 1024, 1536, 2048, and 2880 pixels. Smaller images are not enlarged. For example, `GET /media/preview/2048/a/b/c.jpg` serves the 2048 tier.

The three thumbnail sizes of one source file live in one bundle. The cache mirrors `STORAGE` under `CACHE/preview`, with `.preview` appended to the file name: `STORAGE/a/b/c.jpg` is cached as `CACHE/preview/a/b/c.jpg.preview`.

The bundle is built largest first. Each smaller size is resized from the previous one, so the source is decoded once. The file is replaced by writing a temporary file beside it and renaming it into place, so a crash cannot leave half a bundle.

```text
"NSPM" | version: u8 | count: u8 | source fingerprint: 16 ASCII bytes
count × (longest side: u16 LE | length: u32 LE)
the AVIFs, back to back, in that same order
```

Version is 1. The fingerprint is a hash of the source path, its modification time, and its birth time. A bundle whose fingerprint does not match the file open in front of us is ignored and rendered again.

`has_preview` does not open the bundle. It `stat`s the bundle file and checks that the bundle's modification time is at least the source's. That is a cheaper answer for a directory page. The preview request itself still checks the fingerprint, so a bundle that merely looks new is not sent.

Thumbnail rendering is coalesced: two requests for the same source and fingerprint share one render, and only a few renders run at once.

Each larger tier is generated on demand as a one-entry bundle, for example `CACHE/preview-large/2048/a/b/c.jpg.preview`. Large renders bypass the thumbnail queue and do not create or mark thumbnails as cached. Large tiers can be removed separately. A subject for improvements.
