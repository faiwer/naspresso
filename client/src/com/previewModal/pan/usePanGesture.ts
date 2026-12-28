import { useRef } from "react";

import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import type { CssPixelSize } from "../pixels";
import type { PreviewTrace } from "../previewTrace";
import type { FitRelativeScale } from "../scales";
import { type Velocity } from "../velocity";
import {
  gestureAfterLift,
  calcPanBy,
  startPanGesture,
  type PanDrag,
} from "./oneFingerPan";
import { calcPinchBy, startPinchGesture, type PinchDrag } from "./pinch";
import { useTouchPointers } from "./useTouchPointers";
import { type ZoomPan } from "./zoomPan";

type UsePanGestureArgs = {
  trace: PreviewTrace | null;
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
  onZoomPanRelease: (velocity: Velocity | null) => void;
  /** Freezes the spring or inertia at the values currently on screen. */
  stopAnimation: () => void;
  maxScale: FitRelativeScale;
  fitted: CssPixelSize;
  viewport: CssPixelSize & { element: HTMLElement };
};

type Gesture = PanDrag | PinchDrag;

/** Touch listeners for a pinch and for a one-finger pan once the picture is zoomed. */
export const usePanGesture = ({
  trace,
  pos,
  swipeReleasing,
  cancelPendingSwipe,
  zoomPanRef,
  setZoomPan,
  onZoomPanRelease,
  stopAnimation,
  maxScale,
  fitted,
  viewport,
}: UsePanGestureArgs) => {
  const { pointers, registerTouchDown, registerTouchMove, unregisterTouch } =
    useTouchPointers(pos);
  const gesture = useRef<Gesture | null>(null);

  useAsyncEffect(() => {
    if (gesture.current) {
      trace?.end(gesture.current.kind, { event: "picture-changed" });
    }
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
      // One-finger pan is available only when zoomed in. Otherwise let the
      // spring finish, or this finger would leave the picture stuck midway.
      if (zoomPanRef.current.scale <= 1) return;

      event.stopPropagation();
      stopAnimation();
      gesture.current = startPanGesture(event, zoomPanRef.current.pan, false);
      trace?.start("pan", { scale: zoomPanRef.current.scale });
      return;
    }

    // Pinch gesture.
    event.stopPropagation();
    stopAnimation();
    const [first, second] = [...pointers.values()];
    gesture.current = startPinchGesture(zoomPanRef.current, first, second);
    trace?.end("pan", { event: "pinch-started" });
    trace?.start("pinch", { scale: zoomPanRef.current.scale });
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
      trace?.move("pan");
      activeGesture.velocity.record(event);
      const next = calcPanBy(activeGesture, event, zoomPanRef.current.scale);
      // `null` means the finger hasn't reached the drag threshold yet.
      if (next) {
        // Once the threshold is reached, returning near the starting point
        // must not interrupt the pan.
        activeGesture.live = true;
        if (
          event.clientX !== activeGesture.x ||
          event.clientY !== activeGesture.y
        ) {
          activeGesture.moved = true;
        }
        setZoomPan(next);
      }
      return;
    }

    event.stopPropagation();
    trace?.move("pinch");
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

    // Three cases:
    // - One finger remains after a pinch, scale > 1. Continue as a pan
    //   using the pinch's last pan. No spring animation.
    // - One finger remains after a pinch, scale <= 1. End the gesture.
    // - The last finger is lifted. End the gesture.
    gesture.current = gestureAfterLift(
      activeGesture.kind,
      remaining,
      zoomPanRef.current,
      event.timeStamp,
    );

    if (gesture.current?.kind !== activeGesture.kind) {
      const scale = zoomPanRef.current.scale;
      trace?.end(activeGesture.kind, { event: event.type, scale });
      if (gesture.current) {
        trace?.start(gesture.current.kind, { scale });
      }
    }

    if (!gesture.current) {
      // No active gesture. Swipe becomes available once the picture is
      // at scale 1 and any spring animation has finished.
      const velocity =
        event.type === "pointerup" &&
        activeGesture.kind === "pan" &&
        activeGesture.moved
          ? activeGesture.velocity.release(event)
          : null;
      onZoomPanRelease(velocity);
    }
  };

  return {
    hasTouches: () => pointers.size > 0,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
  };
};
