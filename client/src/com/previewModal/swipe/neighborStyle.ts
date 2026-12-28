import type { CSSProperties } from "react";

import type { CssPixels } from "../pixels";
import { SETTLE_MS } from "./gesture";

/**
 * Extra shift on top of the track's settle. A neighbor whose width differs
 * from the current image would otherwise stop off-center, so this animation
 * runs for the same duration.
 */
export const getNeighborStyle = (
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
