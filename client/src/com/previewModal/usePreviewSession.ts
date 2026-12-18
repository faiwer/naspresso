import { useRef, useStableCallback, useState } from "react";

import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import type { PreviewSession } from "./context";

/** Manages the preview session and any fullscreen mode it enters. */
export const usePreviewSession = () => {
  const [session, setSession] = useState<PreviewSession | null>(null);
  const active = useRef<PreviewOpening | null>(null);

  const show = async (opening: PreviewOpening) => {
    // The modal must enter the top layer after the fullscreen element.
    await opening.fullscreen;
    if (active.current === opening) {
      setSession(opening.session);
    }
  };

  const openPreviewModal = useStableCallback(
    (files: StorageFile[], initialPos: number, segments: string[]) => {
      if (active.current) return;

      nullthrows(files[initialPos], "File not found");
      const session = { files, initialPos, segments };
      const fullscreen = requestPreviewFullscreen();
      const opening = (active.current = { fullscreen, session });

      if (fullscreen) {
        void show(opening);
      } else {
        setSession(session);
      }
    },
  );

  const release = useStableCallback(() => {
    const { fullscreen } = active.current ?? {};
    active.current = null;
    void exitPreviewFullscreen(fullscreen ?? null);
  });

  const close = useStableCallback(() => {
    release();
    setSession(null);
  });

  useAsyncLayoutEffect(() => release, []);

  return { session, openPreviewModal, close };
};

type PreviewOpening = {
  fullscreen: Promise<Element | null> | null;
  session: PreviewSession;
};

const requestPreviewFullscreen = () => {
  const root = document.documentElement;
  if (
    document.fullscreenElement ||
    !document.fullscreenEnabled ||
    !root.requestFullscreen ||
    !window.matchMedia ||
    !window.matchMedia("(pointer: coarse)").matches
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
  const element = await fullscreen;
  if (element && document.fullscreenElement === element) {
    try {
      await document.exitFullscreen();
    } catch {
      // The browser may have already left fullscreen.
    }
  }
};
