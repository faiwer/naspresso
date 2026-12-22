import { type CSSProperties, type RefObject } from "react";

import { hasRunningTransform } from "../../core/helpers/animations";
import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncEffect } from "../../core/hooks/useAsyncEffect";
import type { CssPixels } from "./pixels";
import { SETTLE_MS } from "./swipe/gesture";

type NeighborMotion = {
  side: "left" | "right";
  shift: CssPixels;
  swipeReleasing: boolean;
};

type CenterMotion = {
  side: "center";
  /** `null` leaves the CSS centering in place. */
  zoomPanTransform: string | null;
  zoomPanReleasing: boolean;
  onZoomPanSettled: () => void;
  frameRef: RefObject<HTMLDivElement | null>;
};

type UseFrameMotionArgs = NeighborMotion | CenterMotion;

/**
 * Motion style for one frame. Pinch and pan own the center. A swipe owns a
 * neighbor, including the shift that centers a different width.
 */
export const useFrameMotion = (args: UseFrameMotionArgs): CSSProperties => {
  const zoomPanReleasing = args.side === "center" && args.zoomPanReleasing;
  useAsyncEffect(() => {
    if (!zoomPanReleasing) return;

    // If the last pointer move and release happen in the same frame, the
    // browser may skip the intermediate transform and see no change, so
    // waiting for `transitionend` would leave touch gestures blocked.
    if (!hasRunningTransform(nullthrows(args.frameRef.current))) {
      args.onZoomPanSettled();
    }
  }, [zoomPanReleasing]);

  return motionStyle(args);
};

const motionStyle = (args: UseFrameMotionArgs): CSSProperties =>
  args.side === "center"
    ? centerFrameStyle(args.zoomPanTransform, args.zoomPanReleasing)
    : neighborStyle(args.side, args.shift, args.swipeReleasing);

/**
 * Returns zoom/pan styles or an empty object at rest.
 * Swipe moves the parent track, not the center frame itself.
 */
const centerFrameStyle = (
  zoomPanTransform: string | null,
  zoomPanReleasing: boolean,
): CSSProperties => {
  if (!zoomPanTransform) return {};

  return zoomPanReleasing
    ? {
        transform: zoomPanTransform,
        transition: `transform ${SETTLE_MS}ms ease-out`,
      }
    : { transform: zoomPanTransform };
};

/**
 * Extra shift on top of the track's settle. A neighbor whose width differs
 * from the current image would otherwise stop off-center, so this animation
 * runs for the same duration.
 */
const neighborStyle = (
  side: "left" | "right",
  shift: CssPixels,
  releasing: boolean,
): CSSProperties => {
  if (shift === 0 && !releasing) return {};

  // Resting CSS differs: the left frame is already a transform, the right
  // frame is a `left` offset.
  const value =
    side === "left"
      ? `translate(calc(-100% + ${shift}px), -50%)`
      : `calc(100% + ${shift}px)`;
  const property = side === "left" ? "transform" : "left";

  return releasing
    ? {
        [property]: value,
        transition: `${property} ${SETTLE_MS}ms ease-out`,
      }
    : { [property]: value };
};
