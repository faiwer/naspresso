import { useMemo } from "react";

import { getPeekImageURL } from "../../api/media";
import { getEntryFileUrl, getOriginalEntryName } from "../../api/storage";
import type { StorageFile } from "../../api/storage.io";
import { joinPath } from "../../core/helpers/path";

type Args = {
  segments: string[];
  file: StorageFile;
  width: number;
  height: number;
  enabled: boolean;
};

export const useResizeImage = ({
  segments,
  file,
  width: widthRaw,
  height: heightRaw,
  enabled,
}: Args): null | string => {
  const width = widthRaw * window.devicePixelRatio;
  const height = heightRaw * window.devicePixelRatio;

  return useMemo((): string | null => {
    if (!enabled || !width || !height) return null;

    if (!shouldResize(file, { width, height })) {
      // E.g., an animated file
      return getEntryFileUrl(segments, file, file.originalName != null);
    }

    const path = joinPath([...segments, getOriginalEntryName(file)]);
    return getPeekImageURL(path, Math.round(width), Math.round(height));
  }, [width, height, segments, file, enabled]);
};

const shouldResize = (
  file: StorageFile,
  canvas: { width: number; height: number },
): boolean => {
  const { image } = file;
  if (!image || image.animated) {
    // We can't resize animated images.
    return false;
  }

  // The canvas is too small to render the original image. Save CPU. Make swipes
  // smoother.
  return (
    canvas.width < image.width * RESIZE_BELOW ||
    canvas.height < image.height * RESIZE_BELOW
  );
};

/** If the canvas size is less than 70% of the original image -> resize it */
const RESIZE_BELOW = 0.7;
