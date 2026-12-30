import { z } from "zod";

/** Fields every entry has. Timestamps are Unix milliseconds. */
const StorageEntryBaseIo = z.object({
  name: z.string(),
  /**
   * Path of the folder the entry is in, e.g. `/photos/paris`; `/` for the root.
   * For a folder it's the parent, not its own path.
   */
  location: z.string(),
  modifiedAt: z.number(),
  /** `null` when the filesystem doesn't record it. */
  createdAt: z.number().nullable(),
});

export const StorageDirIo = StorageEntryBaseIo.extend({
  kind: z.literal("dir"),
});

/**
 * How an image carries high dynamic range: `gain_map` is an SDR image plus a
 * gain map (Ultra HDR, ISO 21496-1, Apple with a `tmap` item); `pq` and `hlg`
 * are HDR transfer functions; `unknown` means headers did not settle it (a JPEG
 * XL that packs a JPEG, or an Apple HEIC whose headroom is in MakerNote).
 */
export const HdrIo = z.enum([
  "none",
  "unknown",
  "gain_map",
  "pq",
  "hlg",
  "fake",
]);

/**
 * Where a photo was taken, from its EXIF. `unknown` means it has EXIF that is
 * too costly to read in a listing. `lat` and `lng` are degrees.
 */
export const GeoIo = z.union([
  z.enum(["none", "unknown"]),
  z.object({
    lat: z.number(),
    lng: z.number(),
    /** Two-letter code, or `null` outside any country, e.g. far out at sea. */
    country: z.string().nullable(),
  }),
]);

/** From the image's headers. Pixels, upright: the orientation is applied. */
export const ImageMetadataIo = z.object({
  width: z.number(),
  height: z.number(),
  hdr: HdrIo,
  /** Has frames to play; previews show the first. */
  animated: z.boolean(),
  geo: GeoIo,
  /**
   * From EXIF, in the camera's local time, e.g. `2024-05-01T12:30:00`. Its time
   * zone isn't known.
   */
  takenAt: z.iso.datetime({ local: true }).nullable(),
});

export const StorageFileIo = StorageEntryBaseIo.extend({
  kind: z.literal("file"),
  /** Bytes. */
  size: z.number(),
  /** By magic bytes for images, by extension for everything else. */
  mime: z.string(),
  /** `null` for non-images and for images whose headers couldn't be read. */
  image: ImageMetadataIo.nullable(),
  /** Previews of this version are cached, so asking for one won't wait for a render. */
  hasPreview: z.boolean(),
  /** On-disk name when `name` is decoded. `null` for a normal file. */
  originalName: z.string().nullable(),
});

/** One entry of `GET /storage/ls`. */
export const StorageEntryIo = z.discriminatedUnion("kind", [
  StorageDirIo,
  StorageFileIo,
]);

/** `GET /storage/ls` `encryption`. */
export const EncryptionIo = z.enum(["none", "locked", "unlocked"]);

/** A page of `GET /storage/ls`. */
export const StorageListPageIo = z.object({
  items: z.array(StorageEntryIo),
  /** Pass back as `cursor` for the next page; `null` on the last one. */
  nextCursor: z.string().nullable(),
  /** Entries in the whole directory, across all pages. */
  total: z.number(),
  /** `none` outside an `.nped` directory. `locked` or `unlocked` from its cookie. */
  encryption: EncryptionIo,
  /** Unix milliseconds when an unlocked folder locks again. `null` otherwise. */
  lockAt: z.number().nullable(),
});

export type Hdr = z.infer<typeof HdrIo>;
export type Geo = z.infer<typeof GeoIo>;
export type GeoPoint = Exclude<Geo, string>;
export type ImageMetadata = z.infer<typeof ImageMetadataIo>;
export type StorageDir = z.infer<typeof StorageDirIo>;
export type StorageFile = z.infer<typeof StorageFileIo>;
export type StorageEntry = z.infer<typeof StorageEntryIo>;
export type Encryption = z.infer<typeof EncryptionIo>;
export type StorageListPage = z.infer<typeof StorageListPageIo>;
