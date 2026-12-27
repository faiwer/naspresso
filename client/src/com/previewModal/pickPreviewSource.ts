import { getPreviewUrl } from "../../api/media";
import { getEntryFileUrl, getOriginalEntryName } from "../../api/storage";
import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { joinPath } from "../../core/helpers/path";
import { shouldUseHdrCanvas } from "./hdrImage/shouldUseHdrCanvas";
import {
  asDevicePixels,
  asImagePixels,
  type CssPixels,
  type ImagePixels,
} from "./pixels";
import type { DevicePixelRatio, FitRelativeScale } from "./scales";

type PickPreviewSourceArgs = {
  segments: string[];
  allowOriginal: boolean;
  file: StorageFile;
  width: CssPixels;
  height: CssPixels;
  pixelRatio: DevicePixelRatio;
  zoom: FitRelativeScale;
};

export const pickPreviewSource = ({
  segments,
  allowOriginal,
  file,
  width,
  height,
  pixelRatio,
  zoom,
}: PickPreviewSourceArgs): PreviewSource => {
  const image = nullthrows(file.image);
  const longest = asImagePixels(Math.max(image.width, image.height));
  const targetDeviceEdge = asDevicePixels(
    Math.max(width, height) * pixelRatio * zoom,
  );
  // Allow for rounding when converting the fitted CSS size to physical pixels.
  const needsOriginal = targetDeviceEdge >= longest * (1 - 4 * Number.EPSILON);

  if (!allowOriginal || (!image.animated && !needsOriginal)) {
    for (const size of MODAL_SIZES) {
      // Prefer the original when the preview wouldn't shrink it, unless the
      // browser can't display the original.
      if (allowOriginal && size >= longest) break;

      if (
        // When the display needs fewer pixels than the original, accept a
        // preview that needs at most 15% upscaling.
        (!needsOriginal && targetDeviceEdge <= size * UPSCALE_ALLOWANCE) ||
        // Without the original, stop at full resolution or the largest bucket.
        (!allowOriginal && (size >= longest || size === MAX_PREVIEW_SIZE))
      ) {
        const path = joinPath([...segments, getOriginalEntryName(file)]);
        return {
          url: getPreviewUrl(path, size),
          edge: asImagePixels(Math.min(size, longest)),
          renderer: "img",
        };
      }
    }
  }

  // Use the original file.
  return {
    url: getEntryFileUrl(segments, file, file.originalName != null /* npe */),
    edge: longest,
    renderer: shouldUseHdrCanvas(file) ? "hdrCanvas" : "img",
  };
};

export type PreviewSource = {
  url: string;
  /** The longest side of this source image. */
  edge: ImagePixels;
  /** What draws it: a plain `<img>` or `HdrImage`. */
  renderer: "img" | "hdrCanvas";
};

const MAX_PREVIEW_SIZE = 2880;
/** The sizes BE can make a preview for. The number is the longest side of the
 * image. */
const MODAL_SIZES = [1024, 1536, 2048, MAX_PREVIEW_SIZE] as const;

/** How far a preview may be stretched past its own size before the next one up. */
const UPSCALE_ALLOWANCE = 1.15;
