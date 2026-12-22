import type { StorageFile } from "../../../api/storage.io";
import { nullthrows } from "../../../core/helpers/nullthrows";
import { fittedSize, type Viewport } from "../fittedSize";
import { asImagePixelSize, type CssPixels } from "../pixels";

/** Fitted width of a preview image. Every file in the session has one. */
export const frameWidth = (file: StorageFile, viewport: Viewport): CssPixels =>
  fittedSize(asImagePixelSize(nullthrows(file.image)), viewport).size.width;

/** The neighbor a horizontal drag moves toward, when that image exists. */
export const neighborAt = (
  files: StorageFile[],
  pos: number,
  side: "left" | "right" | null,
  viewport: Viewport,
): { side: "left" | "right"; width: CssPixels } | null => {
  if (side == null) return null;

  const file = files[side === "left" ? pos - 1 : pos + 1] ?? null;
  if (file == null) {
    return null;
  }

  return { side, width: frameWidth(file, viewport) };
};
