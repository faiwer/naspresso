import type { ImageSource } from "../com/image/Image";
import { buildApiUrl, encodePath } from "./core";
import { getEntryPath } from "./storage";
import type { StorageFile } from "./storage.io";

/**
 * URL of `GET /media/preview/{size}/…`: an AVIF of the image `file`, whose
 * longest side is at most `size`. Never upscaled.
 */
export const getPreviewUrl = (file: StorageFile, size: PreviewSize): string =>
  buildApiUrl(`/media/preview/${size}/${encodePath(getEntryPath(file))}`);

/**
 * Return the URL of `GET /media/peek/{width}/{height}/…`: the image fitted in
 * that box, or the original bytes when peek would not shrink it. Never
 * upscaled.
 */
export const getPeekImageURL = (
  file: string,
  width: number,
  height: number,
): string => buildApiUrl(`/media/peek/${width}/${height}/${encodePath(file)}`);

export type PreviewSize = 128 | 256 | 512 | 1024 | 1536 | 2048 | 2880;

/** Gallery thumbnails, as `<Image srcSet>`. */
export const getPreviewSrcSet = (file: StorageFile): ImageSource[] =>
  PREVIEW_SIZES.map((size) => ({ size, url: getPreviewUrl(file, size) }));

const PREVIEW_SIZES: PreviewSize[] = [128, 256, 512];
