import { useRef, useStableCallback, useState } from "react";

import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import { readLocalStorageState } from "../../core/hooks/useLocalStorageState";
import { AUTO_FULLSCREEN_STORAGE } from "./autoFullscreen";
import type { OpenPreviewArgs, PreviewHandle, PreviewSession } from "./context";
import { getUnsupportedImageMimes } from "./formats/imageFormatSupport";

import styles from "./PreviewModal.module.css";

/** Manages the preview session and any fullscreen mode it enters. */
export const usePreviewSession = () => {
  const [session, setSession] = useState<PreviewSession | null>(null);
  const active = useRef<PreviewOpening | null>(null);

  const show = async (opening: PreviewOpening) => {
    // The modal must enter the top layer after the fullscreen element.
    const [unsupportedImageMimes] = await Promise.all([
      getUnsupportedImageMimes(),
      opening.fullscreen,
    ]);
    if (active.current === opening) {
      opening.session = { ...opening.session, unsupportedImageMimes };
      setSession(opening.session);
    }
  };

  const release = useStableCallback(() => {
    const opening = active.current;
    active.current = null;
    document.documentElement.classList.remove(styles.scrollLock);
    if (opening) {
      void exitPreviewFullscreen(opening.fullscreen);
    }
  });

  const close = useStableCallback(() => {
    const onClose = active.current?.onClose;
    release();
    setSession(null);
    onClose?.();
  });

  const updateSession = (
    opening: PreviewOpening,
    patch: Partial<Omit<PreviewSession, "unsupportedImageMimes">>,
  ) => {
    opening.session = { ...opening.session, ...patch };
    if (active.current === opening && opening.session.unsupportedImageMimes) {
      setSession(opening.session);
    }
  };

  const openPreviewModal = useStableCallback(
    (args: OpenPreviewArgs): PreviewHandle | null => {
      // The user managed to click twice before `requestFullscreen` resolved.
      if (active.current) return null;

      const { files, initialPos, segments, onNearEnd, onClose } = args;
      nullthrows(files[initialPos], "File not found");

      const fullscreen = requestPreviewFullscreen(
        readLocalStorageState(...AUTO_FULLSCREEN_STORAGE),
      );
      // The modal covers the layout viewport only, so the document's scrollbar
      // would stay visible in the gutter beside it.
      document.documentElement.classList.add(styles.scrollLock);
      const opening: PreviewOpening = (active.current = {
        fullscreen,
        session: {
          unsupportedImageMimes: null,
          files,
          initialPos,
          segments,
          hasMore: onNearEnd != null,
          isLoading: false,
        },
        onNearEnd: onNearEnd ?? null,
        onClose: onClose ?? null,
      });

      void show(opening);

      return {
        append: (more) =>
          updateSession(opening, {
            files: [...opening.session.files, ...more],
            isLoading: false,
          }),
        fail: () => updateSession(opening, { isLoading: false }),
        end: () => updateSession(opening, { hasMore: false, isLoading: false }),
        close,
      };
    },
  );

  const requestMore = useStableCallback(() => {
    const opening = active.current;
    if (opening?.onNearEnd == null) return;

    const { hasMore, isLoading } = opening.session;
    if (hasMore && !isLoading) {
      updateSession(opening, { isLoading: true });
      opening.onNearEnd(); // Not it's up to the caller to fetch more files.
    }
  });

  useAsyncLayoutEffect(() => release, []);

  return { session, openPreviewModal, requestMore, close };
};

type PreviewOpening = {
  fullscreen: Promise<Element | null> | null;
  session: PreviewSession | PendingPreviewSession;
  /** Calls the given callback when the user navigates the modal close to the
   * last image. */
  onNearEnd: (() => void) | null;
  /** Calls the given callback when the preview is closed. */
  onClose: (() => void) | null;
};

type PendingPreviewSession = Omit<PreviewSession, "unsupportedImageMimes"> & {
  unsupportedImageMimes: null;
};

const requestPreviewFullscreen = (autoFullscreen: boolean) => {
  const root = document.documentElement;
  if (
    document.fullscreenElement ||
    !document.fullscreenEnabled ||
    !root.requestFullscreen ||
    !window.matchMedia ||
    !(autoFullscreen || window.matchMedia("(pointer: coarse)").matches)
  ) {
    return null;
  }

  return root.requestFullscreen().then(
    () => root,
    () => null,
  );
};

const exitPreviewFullscreen = async (
  fullscreen: PreviewOpening["fullscreen"],
) => {
  // The request may still be pending, and resolving it is what enters
  // fullscreen. Wait for it so the exit below sees that element.
  await fullscreen;

  const root = document.documentElement;
  if (document.fullscreenElement === root) {
    try {
      await document.exitFullscreen();
    } catch {
      // The browser may have already left fullscreen.
    }
  }
};
