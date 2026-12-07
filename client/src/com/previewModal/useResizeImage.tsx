import { useState } from "react";

import { getPeekImageURL } from "../../api/media";
import { getEntryFileUrl, getOriginalEntryName } from "../../api/storage";
import type { StorageFile } from "../../api/storage.io";
import { trackError } from "../../core/errors/trackError";
import { joinPath } from "../../core/helpers/path";
import { useAsyncEffect } from "../../core/hooks/useAsyncEffect";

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
}: Args): string | null => {
  const [resizedSrc, setResizedSrc] = useState<string | null>(null);
  const width = widthRaw * window.devicePixelRatio;
  const height = heightRaw * window.devicePixelRatio;

  useAsyncEffect(
    async (signal) => {
      if (!enabled) return;

      const originalSrc = getEntryFileUrl(
        segments,
        file,
        file.originalName != null,
      );

      if (!shouldResize(file, { width, height })) {
        // E.g., an animated file
        setResizedSrc(originalSrc);
        return;
      }

      let record = cache.get(originalSrc);
      if (
        record &&
        width < record.width * DROP_CACHE_ABOVE &&
        height < record.height * DROP_CACHE_ABOVE
      ) {
        // The new canvas size is <= 120% of the cached image size -> reuse the
        // cached image. Resize only if there is no cache or the cache is too small.
        const url = await record.resizePromise
          // Try to show the original image if the resize fails.
          .catch(() => originalSrc);
        if (!signal.aborted) setResizedSrc(url);
        return;
      }

      if (!width || !height) return;

      const handle = Promise.withResolvers<string>();
      record = {
        width,
        height,
        resizePromise: handle.promise,
      };
      cache.set(originalSrc, record);

      try {
        const path = joinPath([...segments, getOriginalEntryName(file)]);
        const resizedUrl = getPeekImageURL(
          path,
          Math.round(width),
          Math.round(height),
        );
        await fetch(resizedUrl, { cache: "force-cache" });

        // Resolve the promise even if the effect is dropped. Why? Because
        // another frame could depend on the same promise because it renders the
        // same file. Since we don't stop resizing — the promise will be resolved
        // eventually.
        handle.resolve(resizedUrl);

        if (!signal.aborted) setResizedSrc(resizedUrl);
      } catch (error) {
        trackError(`Could not resize image`, {
          feature: "previewModal",
          origin: "useResizeImage",
          cause: error,
        });
        handle.resolve(originalSrc);
        if (!signal.aborted) setResizedSrc(originalSrc);
      }
    },
    [width, height, file, enabled],
  );

  return resizedSrc;
};

/** The resized image is cached by the original source URL. */
const cache = new Map<string, CacheRecord>();

type CacheRecord = {
  /** A promise of a BLOB URL. */
  resizePromise: Promise<string>;
  width: number;
  height: number;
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
/** If the canvas size is less than 120% of the cached image size -> reuse the
 * cached image */
const DROP_CACHE_ABOVE = 1.2;
