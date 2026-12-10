import { useRef } from "react";

import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import {
  gestureAfterLift,
  calcPanBy,
  startPanGesture,
  type PanDrag,
} from "./oneFingerPan";
import { calcPinchBy, startPinchGesture, type PinchDrag } from "./pinch";
import { useTouchPointers } from "./useTouchPointers";
import { type Size, type ZoomPan } from "./zoomPan";

type UsePanGestureArgs = {
  pos: number;
  /** True during the landing animation after a swipe that passed the drag
   * threshold, or after an arrow navigation. */
  swipeReleasing: boolean;
  /** Drops a swipe that has not passed the drag threshold. False once that
   * swipe owns it. A swipe that already passed the drag threshold keeps the
   * gesture */
  cancelPendingSwipe: () => boolean;
  zoomPanRef: { current: ZoomPan };
  setZoomPan: (next: ZoomPan) => void;
  maxScale: number;
  /** The size of the picture fitted to the viewport without zooming. */
  fitted: Size;
  viewport: Size & { element: HTMLElement };
};

type Gesture = PanDrag | PinchDrag;

/** Touch listeners for a pinch and for a one-finger pan once the picture is zoomed. */
export const usePanGesture = ({
  pos,
  swipeReleasing,
  cancelPendingSwipe,
  zoomPanRef,
  setZoomPan,
  maxScale,
  fitted,
  viewport,
}: UsePanGestureArgs) => {
  const { pointers, registerTouchDown, registerTouchMove, unregisterTouch } =
    useTouchPointers(pos);
  const gesture = useRef<Gesture | null>(null);

  useAsyncEffect(() => {
    gesture.current = null;
  }, [pos]);

  /** Catches pointer down events and starts the appropriate gesture when needed. */
  const onPointerDown = (event: PointerEvent) => {
    if (swipeReleasing || event.pointerType !== "touch") return;

    // It's the 2nd finger. Enough to start a pinch gesture. If
    // `cancelPendingSwipe` returns `false`, the swipe gesture passed the drag
    // threshold. In such a case we cannot start a pinch gesture.
    if (pointers.size === 1 && !cancelPendingSwipe()) return;

    const count = registerTouchDown(event);

    // Unsupported gesture.
    if (count == null) return;

    if (count === 1) {
      // Cannot pan if the picture is smaller than the viewport.
      if (zoomPanRef.current.scale <= 1) return;

      event.stopPropagation();
      gesture.current = startPanGesture(event, zoomPanRef.current.pan, false);
      return;
    }

    // Pinch gesture.
    event.stopPropagation();
    const [first, second] = [...pointers.values()];
    gesture.current = startPinchGesture(zoomPanRef.current, first, second);
  };

  const onPointerMove = (event: PointerEvent) => {
    // Filter out unrelated events.
    if (!registerTouchMove(event)) return;

    const activeGesture = gesture.current;
    // No active pan/pinch gesture. Possibly a swipe gesture is in progress.
    if (!activeGesture) return;

    if (activeGesture.kind === "pan") {
      // Wrong finger. Ignore it.
      if (event.pointerId !== activeGesture.pointerId) return;

      event.stopPropagation();
      const next = calcPanBy(
        activeGesture,
        event,
        zoomPanRef.current.scale,
        fitted,
        viewport,
      );
      // !next means the finger has not passed the drag threshold. It still can
      // be a swipe gesture.
      if (next) setZoomPan(next);
      return;
    }

    event.stopPropagation();
    setZoomPan(
      calcPinchBy(activeGesture, pointers, maxScale, fitted, viewport),
    );
  };

  const onPointerUp = (event: PointerEvent) => {
    const remaining = unregisterTouch(event);

    // Filter out unrelated events.
    if (remaining == null) return;

    const activeGesture = gesture.current;
    // No active pan/pinch gesture. Possibly a swipe gesture is in progress.
    if (activeGesture == null) return;

    event.stopPropagation();

    // Start the pan gesture if possible.
    gesture.current = gestureAfterLift(
      activeGesture.kind,
      remaining,
      zoomPanRef.current,
    );
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
  };
};
