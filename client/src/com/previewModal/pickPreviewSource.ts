import { getPreviewUrl } from "../../api/media";
import { getEntryFileUrl, getOriginalEntryName } from "../../api/storage";
import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { joinPath } from "../../core/helpers/path";
import {
  asDevicePixels,
  asImagePixels,
  type CssPixels,
  type ImagePixels,
} from "./pixels";
import type { DevicePixelRatio, FitRelativeScale } from "./scales";

type PickPreviewSourceArgs = {
  segments: string[];
  file: StorageFile;
  width: CssPixels;
  height: CssPixels;
  pixelRatio: DevicePixelRatio;
  zoom: FitRelativeScale;
};

export const pickPreviewSource = ({
  segments,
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

  if (!image.animated && !needsOriginal) {
    for (const size of MODAL_SIZES) {
      // Prefer the original file. No need to request a preview larger than the
      // original. Reconsider this if we want to show unsupported by this
      // browser formats.
      if (size >= longest) break;

      // Allow to upscale up to 15% of the original size. A tradeoff between
      // quality and performance.
      if (targetDeviceEdge <= size * UPSCALE_ALLOWANCE) {
        const path = joinPath([...segments, getOriginalEntryName(file)]);
        return { url: getPreviewUrl(path, size), edge: asImagePixels(size) };
      }
    }
  }

  // Use the original file.
  return {
    url: getEntryFileUrl(segments, file, file.originalName != null /* npe */),
    edge: longest,
  };
};

export type PreviewSource = {
  url: string;
  /** The longest side of this source image. */
  edge: ImagePixels;
};

/** The sizes BE can make a preview for. The number is the longest side of the
 * image. */
const MODAL_SIZES = [1024, 1536, 2048, 2880] as const;

/** How far a preview may be stretched past its own size before the next one up. */
const UPSCALE_ALLOWANCE = 1.15;
