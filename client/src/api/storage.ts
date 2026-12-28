import { joinPath, splitPath } from "../core/helpers/path";
import {
  apiGet,
  buildApiUrl,
  encodePath,
  type ApiRequestOptions,
} from "./core";
import type { StorageEntry } from "./storage.io";
import { StorageListPageIo, type StorageListPage } from "./storage.io";

/**
 * `GET /storage/ls?path=…&cursor=…&limit=…`: a page of a directory inside `STORAGE`,
 * directories first, then by name ignoring case.
 */
export const getListStorage = (
  path: string,
  { cursor, limit, ...options }: ListStorageOptions = {},
): Promise<StorageListPage> =>
  apiGet("/storage/ls", StorageListPageIo, {
    ...options,
    query: { path, cursor: cursor ?? undefined, limit },
  });

/** URL of `GET /storage/file/…`: the bytes of a file inside `STORAGE`, e.g. `/a/b/c.jpg`. */
export const getFileUrl = (file: string, unlocked = false): string =>
  buildApiUrl(`/storage/file/${encodePath(file)}`, {
    decode: unlocked || undefined,
  });

/** Path on disk inside `STORAGE`, e.g. `/a/b/c.jpg`. Unique per entry. */
export const getEntryPath = (entry: StorageEntry): string =>
  joinPath([...splitPath(entry.location), getOriginalEntryName(entry)]);

/** {@link getFileUrl} for `entry`, decoded when its name is. */
export const getEntryFileUrl = (entry: StorageEntry): string =>
  getFileUrl(
    getEntryPath(entry),
    entry.kind === "file" && entry.originalName != null,
  );

/** Name on disk. A decoded file keeps that name in `originalName`. */
const getOriginalEntryName = (entry: StorageEntry): string =>
  entry.kind === "file" ? (entry.originalName ?? entry.name) : entry.name;

type ListStorageOptions = Omit<ApiRequestOptions, "query"> & {
  /** `nextCursor` of the previous page; `null` for the first one. */
  cursor?: string | null;
  /** Page size; the server's default when omitted. */
  limit?: number;
};

export const isEncryptedFolder = (segment: string) => segment.endsWith(".nped");

export const isWithinEncryptedFolder = (segments: string[]): boolean =>
  segments.some(isEncryptedFolder);

/**
 * The innermost `.nped` directory on `segments`. Unlock cookies are stored for
 * that directory, including when the listing is one of its descendants.
 */
export const getEncryptedDirPath = (segments: string[]): string | null => {
  let end = -1;
  for (let index = 0; index < segments.length; index++) {
    if (isEncryptedFolder(segments[index])) {
      end = index;
    }
  }
  return end < 0 ? null : joinPath(segments.slice(0, end + 1));
};
