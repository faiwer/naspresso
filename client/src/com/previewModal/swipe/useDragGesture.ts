import { useRef } from "react";

import type { StorageFile } from "../../../api/storage.io";
import type { Viewport } from "../fittedSize";
import { asCssPixels, type CssPixels } from "../pixels";
import type { PreviewTrace } from "../previewTrace";
import {
  getCommitDelta,
  dragTranslate,
  getSnapDistance,
  commitTranslate,
} from "./gesture";
import { type Motion } from "./motion";
import { sampleDrag, sampleRelease, startDrag, type Drag } from "./pointer";
import { frameWidth, neighborAt } from "./widths";

type UseDragGestureArgs = {
  trace: PreviewTrace | null;
  files: StorageFile[];
  pos: number;
  viewport: Viewport | null;
  settling: boolean;
  /** Blocks swipe while scale differs from 1 or the spring is running. */
  isZoomedRef: { current: boolean };
  setMotion: (update: (motion: Motion) => Motion) => void;
};

/** Pointer handlers for one touch drag across the strip. */
export const useDragGesture = ({
  trace,
  files,
  pos,
  viewport,
  settling,
  isZoomedRef,
  setMotion,
}: UseDragGestureArgs) => {
  const dragRef = useRef<Drag | null>(null);

  const onPointerDown = (event: PointerEvent) => {
    if (
      // A zoomed picture pans instead.
      isZoomedRef.current ||
      // No mouse-swipe gesture.
      event.pointerType !== "touch" ||
      // No swipes during the release animation.
      settling ||
      // A second finger?
      dragRef.current
    ) {
      return;
    }
    dragRef.current = startDrag(event);
  };

  const onPointerMove = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (
      // Dragging is not in progress.
      !drag ||
      // Wrong finger
      event.pointerId !== drag.pointerId ||
      // The viewport dimensions are not yet available. Impossible
      viewport == null
    ) {
      return;
    }

    const sample = sampleDrag(drag, event);
    dragRef.current = sample.drag;

    if (!sample.drag.pastThreshold) {
      return;
    }

    const currentWidth = frameWidth(files[pos], viewport);
    const neighbor = neighborAt(files, pos, getSwipeSide(sample.dx), viewport);
    if (!drag.pastThreshold) {
      trace?.start("swipe", { side: getSwipeSide(sample.dx) });
    }
    trace?.move("swipe");
    setMotion((prev) => ({
      ...prev,
      translateX: dragTranslate(
        sample.dx,
        viewport.width,
        currentWidth,
        neighbor != null,
      ),
      promoted: neighbor?.side ?? null,
    }));
  };

  const onPointerUp = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (
      // Dragging is not in progress.
      !drag ||
      // Wrong finger
      event.pointerId !== drag.pointerId
    ) {
      return;
    }

    dragRef.current = null; // Stop dragging.

    if (!drag.pastThreshold || viewport == null) {
      return; // The movement was too short to be a real drag.
    }

    const { dx, velocityXPerMs } = sampleRelease(drag, event);
    const currentWidth = frameWidth(files[pos], viewport);
    const neighbor = neighborAt(files, pos, getSwipeSide(dx), viewport);
    const snapDistance = neighbor
      ? getSnapDistance(viewport.width, currentWidth)
      : null;
    const delta = getCommitDelta(dx, velocityXPerMs, snapDistance);
    trace?.end("swipe", { delta, event: event.type });
    trace?.start("swipe-settle", { delta, input: event.type });
    const translateX =
      delta === 0 || snapDistance == null
        ? asCssPixels(0)
        : commitTranslate(delta, snapDistance);

    setMotion((prev) => ({
      ...prev,
      translateX,
      settling: true,
      delta,
    }));
  };

  /** Drops a swipe that has not passed the drag threshold. False once that
   * swipe gesture passed the drag threshold. */
  const cancelPending = (): boolean => {
    const drag = dragRef.current;

    // No drag in progress.
    if (drag == null) return true;

    // The swipe gesture passed the drag threshold. No pinch gesture is possible.
    if (drag.pastThreshold) return false;

    // The swipe threshold is not passed, cancel the swipe gesture to be able to
    // start a pinch gesture.
    dragRef.current = null;
    return true;
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    cancelPending,
  };
};

const getSwipeSide = (dx: CssPixels): "left" | "right" | null =>
  dx === 0 ? null : dx > 0 ? "left" : "right";
