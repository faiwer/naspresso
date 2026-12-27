import { useState, useStableCallback } from "react";

import type { StorageFile } from "../../../api/storage.io";
import type { Viewport } from "../fittedSize";
import type { PreviewTrace } from "../previewTrace";
import {
  commitTranslate,
  getSnapDistance,
  type SideDownloaded,
} from "./gesture";
import { initialMotion, type Motion } from "./motion";
import { useDragGesture } from "./useDragGesture";
import { frameWidth, neighborAt } from "./widths";

/** Touch swipe between the images already in the session. */
export const usePreviewSwipe = (
  files: StorageFile[],
  pos: number,
  setPos: (pos: number) => void,
  viewport: Viewport | null,
  isZoomedRef: { current: boolean },
  trace: PreviewTrace | null,
) => {
  const [motion, setMotion] = useState(initialMotion);

  const gesture = useDragGesture({
    trace,
    files,
    pos,
    viewport,
    settling: motion.settling,
    isZoomedRef,
    setMotion,
  });

  const markDownloaded = useStableCallback((side: keyof SideDownloaded) => {
    setMotion((prev) => ({
      ...prev,
      downloaded: { ...prev.downloaded, [side]: true },
    }));
  });

  // Callback for non-swipe navigation. Just to reuse the same animation code.
  const navigate = useStableCallback((delta: -1 | 1) => {
    if (motion.settling || viewport == null) return;

    const neighbor = neighborAt(
      files,
      pos,
      delta > 0 ? "right" : "left",
      viewport,
    );
    // The 1st or the last image has no neighbor at the given direction.
    if (neighbor == null) return;

    trace?.start("swipe-settle", { delta, input: "navigation" });
    setMotion((prev) => ({
      ...prev,
      translateX: commitTranslate(
        delta,
        getSnapDistance(viewport.width, frameWidth(files[pos], viewport)),
      ),
      settling: true,
      delta,
      promoted: neighbor.side,
    }));
  });

  return {
    translateX: motion.translateX,
    settling: motion.settling,
    promoted: motion.promoted,
    downloaded: motion.downloaded,
    markDownloaded,
    navigate,
    onSettled: useOnSettled(pos, setMotion, setPos, trace),
    ...gesture,
  };
};

const useOnSettled = (
  pos: number,
  setMotion: (update: (motion: Motion) => Motion) => void,
  setPos: (pos: number) => void,
  trace: PreviewTrace | null,
) => {
  return useStableCallback(() => {
    trace?.end("swipe-settle");
    let delta: -1 | 0 | 1;

    setMotion((prev) => {
      delta = prev.delta;
      return delta === 0
        ? { ...initialMotion, downloaded: prev.downloaded }
        : initialMotion;
    });

    // The swipe is done. Update the position.
    setPos(pos + delta!);
  });
};
