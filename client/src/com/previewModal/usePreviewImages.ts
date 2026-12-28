import { useLayoutEffect, useState } from "react";

import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import type { PreviewSource } from "./pickPreviewSource";
import { SETTLE_MS } from "./swipe/gesture";

type PreviewImagesArgs = {
  /** The desired image to show. The best for the current conditions. */
  desired: PreviewSource;
  /** Do not download the image if false. */
  enabled: boolean;
  /** Whether the image can be upgraded to a larger one. */
  canUpgrade: boolean;
  /** The map of previously successfully loaded images. */
  rememberedSources: Map<string, PreviewSource>;
  /** The key in the remembered sources. */
  entryPath: string;
  /** `performance.now()` of the last gesture or animation step. */
  lastMotionAt: { current: number };
  /** Report when the image is paintable. */
  onLoad?: () => void;
};

export const usePreviewImages = ({
  desired,
  enabled,
  canUpgrade,
  rememberedSources,
  entryPath,
  lastMotionAt,
  onLoad,
}: PreviewImagesArgs) => {
  const [images, setImages] = useState<Images>({
    visible: null,
    selected: null,
    restoring: false,
    failedUrl: null,
  });

  useAsyncLayoutEffect(() => {
    if (!enabled) return;

    setImages((current) => {
      if (!current.selected) {
        const remembered = rememberedSources.get(entryPath);
        return {
          ...current,
          // If the image was already loaded & decoded (`remembered`) — use it.
          // It might be shown immediately (browser cache). Otherwise load the
          // desired image, as the most optimal for the current conditions.
          selected: remembered ?? desired,
          // Since the `remembered` image might be smaller than the desired one,
          // we set this flag to true. The following `onDecoded` will flip it to
          // false and THIS effect will "upgrade" the image to the desired one.
          //
          // Also it allows us to avoid loading the `desired` image if the
          // `remembered` is larger. Downscaling the image is not a problem.
          restoring: remembered != null,
        };
      }

      if (
        // Only the center frame can be upgraded.
        !canUpgrade ||
        // Wait until the image from `rememberedSources` is decoded or failed.
        current.restoring ||
        // Ignore `desired` if a bigger one is being loaded/shown.
        desired.edge <= current.selected.edge
      ) {
        return current;
      }

      // Start to load the desired image.
      return { ...current, selected: desired };
    });
  }, [enabled, canUpgrade, images.restoring, desired.url, desired.edge]);

  const { visible, selected } = images;
  const hasVisible = visible != null;

  // Update the map of previously successfully loaded images once we load a new
  // one. It must be larger than the previous one of the same entryPath.
  useAsyncLayoutEffect(() => {
    if (
      visible &&
      // Restoring a canvas means decoding and drawing the whole huge photo again.
      visible.renderer !== "hdrCanvas" &&
      visible.edge > (rememberedSources.get(entryPath)?.edge ?? -1)
    ) {
      rememberedSources.set(entryPath, visible);
    }
  }, [visible, entryPath]);

  // Report when the image for this entry is paintable. It's used to unblock
  // another frames that are waiting for this one (center -> right -> left).
  useLayoutEffect(() => {
    if (enabled && hasVisible) {
      onLoad?.();
    }
  }, [enabled, hasVisible, onLoad]);

  const onDecoded = async (url: string) => {
    // Replacing a shown image might drop frames, so don't do it in motion.
    if (hasVisible) {
      await waitForQuiet(lastMotionAt);
    }

    setImages((current) =>
      current.selected?.url === url && current.visible?.url !== url
        ? { ...current, visible: current.selected, restoring: false }
        : current,
    );
  };

  const onFailed = (url: string) => {
    setImages((current) =>
      current.selected?.url === url && current.restoring
        ? // The `remembered` image failed to load. Try with the `desired` one, if
          // it's larger.
          { ...current, restoring: false, failedUrl: url }
        : // The `desired` image failed to load. C'est la vie.
          current.selected?.url === url
          ? { ...current, failedUrl: url }
          : current,
    );
  };

  // `pending` images means:
  // - the 1st image to load and show
  // - or a larger image of the same entry to replace the shown one
  const pending = selected?.url !== visible?.url ? selected : null;

  return {
    visible,
    pending,
    /** A larger image is loading to replace the shown one. */
    upgrading:
      visible != null && pending != null && pending.url !== images.failedUrl,
    /** Nothing is shown, and the image to show failed to load. */
    failed:
      visible == null && pending != null && pending.url === images.failedUrl,
    onDecoded,
    onFailed,
  };
};

/**
 * How long the preview must stay still before a shown image is replaced. A
 * settle animation counts as motion only at its start, so this outlasts it.
 */
export const QUIET_MS = SETTLE_MS + 100;

const waitForQuiet = async (lastMotionAt: { current: number }) => {
  const getRemaining = () =>
    lastMotionAt.current + QUIET_MS - performance.now();

  // The preview might move again during the wait.
  for (let left = getRemaining(); left > 0; left = getRemaining()) {
    await new Promise((resolve) => setTimeout(resolve, left));
  }
};

type Images = {
  /** The image that is ready to be painted. */
  visible: PreviewSource | null;
  /** The image to show, which is not yet fetched or decoded. May be equal to
   * `visible`. */
  selected: PreviewSource | null;
  /** True when `selected` targets an image from `rememberedSources`. Such an
   * image might be in the browser cache and thus might be shown immediately. */
  restoring: boolean;
  /** The last `selected` image that failed to load. */
  failedUrl: string | null;
};
