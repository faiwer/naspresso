import { asCssPixels, type CssPixels } from "../pixels";
import type { FitRelativeScale } from "../scales";
import { DRAG_THRESHOLD_PX } from "../swipe/gesture";
import { trackVelocity, type VelocityTracker } from "../velocity";
import { asPan, type Pan, type ZoomPan } from "./zoomPan";

export type PanDrag = {
  kind: "pan";
  pointerId: number;
  origin: Pan;
  x: CssPixels;
  y: CssPixels;
  /** True once the drag threshold is reached or when continuing a pinch as a pan. */
  live: boolean;
  /** True once the picture has actually been panned with one finger.
   * Unlike `live`, stays false immediately after a pinch ends.
   * Required to start inertia on release. */
  moved: boolean;
  velocity: VelocityTracker;
};

export const startPanGesture = (
  event: PointerEvent,
  pan: Pan,
  live: boolean,
  time = event.timeStamp,
): PanDrag => ({
  kind: "pan",
  pointerId: event.pointerId,
  origin: pan,
  x: asCssPixels(event.clientX),
  y: asCssPixels(event.clientY),
  live,
  moved: false,
  velocity: trackVelocity(event, time),
});

/** The zoom after this move. `null` until the finger passes the drag threshold. */
export const calcPanBy = (
  drag: PanDrag,
  event: PointerEvent,
  scale: FitRelativeScale,
): ZoomPan | null => {
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;

  // Ignore small movements until the user starts dragging.
  if (!drag.live && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return null;

  return {
    // May still exceed maxScale if a pinch continued as a pan.
    scale,
    // Raw pan state. Unrubberized and unclamped. Initial pan + finger's displacement.
    pan: asPan(drag.origin.x + dx, drag.origin.y + dy),
  };
};

/** A pinch that loses a finger keeps panning when the picture is still zoomed. */
export const gestureAfterLift = (
  kind: "pan" | "pinch",
  remaining: PointerEvent[],
  zoom: ZoomPan,
  liftTime: number,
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

  // Continue the pinch as a one-finger pan without a drag threshold.
  // Measure velocity from the moment the other finger lifted.
  return startPanGesture(finger, zoom.pan, true, liftTime);
};
