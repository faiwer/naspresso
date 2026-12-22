import { asCssPixels, type CssPixels, type CssPixelsPerMs } from "../pixels";
import { rubberBand } from "../rubberBand";

/** Finger travel that counts as a drag rather than a tap. */
export const DRAG_THRESHOLD_PX = asCssPixels(8);

/** A slow finger commits after this fraction of the way to the neighbor. */
export const SNAP_FRACTION = 0.1;

/** A flick is projected forward by this many milliseconds. */
export const FLICK_MS = 150;

/** How long the settle animation takes, in milliseconds. */
export const SETTLE_MS = 250;

/**
 * How far the track travels to take the current image fully off screen.
 * The neighbor is shifted so this same distance leaves it centered.
 */
export const getSnapDistance = (
  viewportWidth: CssPixels,
  currentWidth: CssPixels,
): CssPixels => asCssPixels((viewportWidth + currentWidth) / 2);

/**
 * Extra x offset that centers a neighbor whose width differs from the current
 * image. Zero until the track moves, so that neighbor's inner edge stays on the
 * viewport edge.
 *
 * A committed swipe moves the current image fully off-screen. If the neighbor
 * has a different width, it needs an additional offset to finish centered.
 */
export const neighborShift = (
  translateX: CssPixels,
  snapDistance: CssPixels,
  currentWidth: CssPixels,
  neighborWidth: CssPixels,
  side: "left" | "right",
): CssPixels => {
  if (snapDistance <= 0) {
    return asCssPixels(0); // No drag or settle animation.
  }

  const progress =
    side === "right"
      ? Math.max(0, -translateX / snapDistance)
      : Math.max(0, translateX / snapDistance);
  if (progress === 0) {
    return asCssPixels(0);
  }
  const outward = ((currentWidth - neighborWidth) / 2) * progress;
  return asCssPixels(side === "right" ? outward : -outward);
};

/**
 * Track `translateX` while the finger is down. Positive `dx` moves the
 * picture right.
 */
export const dragTranslate = (
  dx: CssPixels,
  viewportWidth: CssPixels,
  currentWidth: CssPixels,
  hasNeighbor: boolean,
): CssPixels => {
  const sign = Math.sign(dx);
  if (sign === 0) {
    return asCssPixels(0);
  }

  const distance = Math.abs(dx);

  if (!hasNeighbor) {
    return asCssPixels(sign * rubberBand(distance, viewportWidth));
  }

  const snap = getSnapDistance(viewportWidth, currentWidth);
  if (distance <= snap) {
    // Keep the shift in proportion to the distance.
    return dx;
  }

  // Rubber-band the rest.
  return asCssPixels(
    sign * (snap + rubberBand(distance - snap, viewportWidth)),
  );
};

/**
 * Index change on release. `-1` is the previous image, `1` the next, `0`
 * slides back. `snapDistance` is null when that side has no image.
 */
export const getCommitDelta = (
  dx: CssPixels,
  velocityXPerMs: CssPixelsPerMs,
  snapDistance: CssPixels | null,
): -1 | 0 | 1 => {
  if (
    // No neighbour
    snapDistance == null ||
    // No movement
    dx === 0
  ) {
    return 0;
  }

  const sign = Math.sign(dx);
  const velocityAbs =
    Math.sign(velocityXPerMs) === sign
      ? Math.abs(velocityXPerMs)
      : // Ignore velocity that points back toward the starting position.
        0;
  const score = Math.abs(dx) + velocityAbs * FLICK_MS;
  if (score < snapDistance * SNAP_FRACTION) {
    // Either too short movement or too slow speed
    return 0;
  }

  return sign > 0 ? -1 : 1;
};

/**
 * Track offset that carries the current image fully off screen toward `delta`.
 * Positive `delta` is the next image, so the track moves left.
 */
export const commitTranslate = (
  delta: -1 | 1,
  snapDistance: CssPixels,
): CssPixels => (delta > 0 ? asCssPixels(-snapDistance) : snapDistance);

export type SideDownloaded = { left: boolean; center: boolean; right: boolean };
