import type { ImageSource } from "../com/image/Image";
import { buildApiUrl, encodePath } from "./core";

/**
 * URL of `GET /media/preview/{size}/…`: an AVIF of an image inside `STORAGE`,
 * e.g. `/a/b/c.jpg`, whose longest side is at most `size`. Never upscaled.
 */
export const getPreviewUrl = (file: string, size: PreviewSize): string =>
  buildApiUrl(`/media/preview/${size}/${encodePath(file)}`);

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
export const getPreviewSrcSet = (file: string): ImageSource[] =>
  PREVIEW_SIZES.map((size) => ({ size, url: getPreviewUrl(file, size) }));

const PREVIEW_SIZES: PreviewSize[] = [128, 256, 512];
