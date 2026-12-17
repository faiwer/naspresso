import { DRAG_THRESHOLD_PX } from "../swipe/gesture";
import { type Pan, type ZoomPan } from "./zoomPan";

export type PanDrag = {
  kind: "pan";
  pointerId: number;
  origin: Pan;
  x: number;
  y: number;
  /** True once the drag threshold is reached or when continuing a pinch as a pan. */
  live: boolean;
};

export const startPanGesture = (
  event: PointerEvent,
  pan: Pan,
  live: boolean,
): PanDrag => ({
  kind: "pan",
  pointerId: event.pointerId,
  origin: pan,
  x: event.clientX,
  y: event.clientY,
  live,
});

/** The zoom after this move. `null` until the finger passes the drag threshold. */
export const calcPanBy = (
  drag: PanDrag,
  event: PointerEvent,
  scale: number,
): ZoomPan | null => {
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;

  // Ignore small movements until the user starts dragging.
  if (!drag.live && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return null;

  return {
    // May still exceed maxScale if a pinch continued as a pan.
    scale,
    // Raw pan state. Unrubberized and unclamped. Initial pan + finger's displacement.
    pan: {
      x: drag.origin.x + dx,
      y: drag.origin.y + dy,
    },
  };
};

/** A pinch that loses a finger keeps panning when the picture is still zoomed. */
export const gestureAfterLift = (
  kind: "pan" | "pinch",
  remaining: PointerEvent[],
  zoom: ZoomPan,
): PanDrag | null => {
  const [finger] = remaining;
  if (
    kind !== "pinch" ||
    // Pan gesture is available only when the picture is zoomed.
    zoom.scale <= 1 ||
    // No finger left.
    !finger
  ) {
    return null;
  }

  // Start a pan gesture if possible.
  return startPanGesture(finger, zoom.pan, true);
};
