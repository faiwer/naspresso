import type { StorageFile } from "../../../api/storage.io";
import { IS_ANDROID } from "../../../core/helpers/browser";

/**
 * Whether to show the original of `file` with `HdrImage`. Android Chrome can't
 * keep such a large image decoded, so an `<img>` freezes the page on zoom.
 */
export const shouldUseHdrCanvas = ({ mime, image }: StorageFile): boolean =>
  IS_ANDROID &&
  mime === "image/jpeg" &&
  image?.hdr === "gain_map" &&
  image.width * image.height > MIN_PIXELS &&
  // Absent outside of HTTPS and localhost.
  "gpu" in navigator &&
  "OffscreenCanvas" in window &&
  window.matchMedia("(pointer: coarse)").matches &&
  window.matchMedia("(dynamic-range: high)").matches;

/**
 * Chrome's budget for decoded images is 128 MiB, shared by all of them. A photo
 * with a full-size gain map takes 6 bytes per pixel.
 */
const MIN_PIXELS = 16_000_000;
