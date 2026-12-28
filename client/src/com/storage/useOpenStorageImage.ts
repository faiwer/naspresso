import { useStableCallback, useState } from "react";

import { getEntryPath } from "../../api/storage";
import type { StorageEntry, StorageFile } from "../../api/storage.io";
import { useAsyncEffect } from "../../core/hooks/useAsyncEffect";
import { useErrorToast } from "../../core/hooks/useErrorToast";
import {
  usePreviewModalContextX,
  type PreviewHandle,
} from "../previewModal/context";
import type { StorageFeed } from "./useStorageFeed";

/**
 * Opens `file` in the preview modal at its place among the images in `feed`,
 * and pages `feed` on as the preview nears its last image.
 */
export const useOpenStorageImage = (feed: StorageFeed) => {
  const { openPreviewModal } = usePreviewModalContextX();
  const [preview, setPreview] = useState<OpenPreview | null>(null);

  useErrorToast(preview?.failed ?? null, {
    title: "Couldn't load more images",
  });

  useAsyncEffect(() => {
    // The preview modal is closed. Nothing to do.
    if (preview == null) return;

    const { handle, sent, wanted, failed } = preview;

    if (feed.items.length < sent) {
      // Only an npe-lock restarts the listing while the preview is open.
      handle.close();
      return;
    }

    if (feed.items.length > sent) {
      const images = feed.items.slice(sent).filter(isPreviewImage);
      if (images.length > 0) {
        handle.append(images);
      }
      setPreview({
        ...preview,
        sent: feed.items.length,
        // Try again. The previous batch didn't yield any images.
        wanted: wanted && images.length === 0,
      });
      return;
    }

    // The preview did NOT ask for more images, or they are still loading.
    if (!wanted || feed.isLoading) return;

    if (feed.error == null) {
      if (feed.canLoadMore) {
        feed.loadMore();
      } else {
        handle.end();
        setPreview({ ...preview, wanted: false });
      }
    } else if (feed.error === failed) {
      // The previous attempt failed. Retry.
      feed.retry();
    } else {
      handle.fail();
      setPreview({ ...preview, wanted: false, failed: feed.error });
    }
  }, [preview, feed.items, feed.isLoading, feed.error]);

  return useStableCallback(function openStorageImage(file: StorageFile) {
    const files = feed.items.filter(isPreviewImage);
    const path = getEntryPath(file);
    const pos = files.findIndex((item) => getEntryPath(item) === path);

    const handle = openPreviewModal({
      files,
      initialPos: pos,
      onNearEnd: () => setPreview((prev) => prev && { ...prev, wanted: true }),
      onClose: () => setPreview(null),
    });

    // Likely a double click before fullscreen resolved.
    if (handle == null) return;

    if (!feed.canLoadMore && !feed.isLoading && feed.error == null) {
      handle.end();
    }

    setPreview({
      handle,
      sent: feed.items.length,
      wanted: false,
      failed: null,
    });
  });
};

/** An image the preview can show, including one whose headers could not be read. */
export const isPreviewImage = (entry: StorageEntry): entry is StorageFile =>
  entry.kind === "file" && entry.image != null;

/** The preview this hook opened and feeds. */
type OpenPreview = {
  handle: PreviewHandle;
  /** How many feed entries the preview has seen, images or not. */
  sent: number;
  /** The preview asked for more and has no new images yet. */
  wanted: boolean;
  /** The error already answered with `fail()`; asking again retries it. */
  failed: Error | null;
};
