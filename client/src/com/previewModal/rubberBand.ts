/** Rubber-band resistance. The first pixels move by `1 / this`. */
const RUBBER_STIFFNESS = 3;

/**
 * Offset while there is nothing to land on. It approaches `size` and never
 * reaches it.
 */
export const rubberBand = (distance: number, size: number): number => {
  if (distance <= 0 || size <= 0) {
    return 0;
  }
  return (distance * size) / (distance + RUBBER_STIFFNESS * size);
};

/** Undo resistance only up to the overflow carried over from the previous gesture. */
export const unrubberBand = (
  distance: number,
  size: number,
  rawStart: number,
): number => {
  const shownStart = rubberBand(rawStart, size);
  // New overflow stays raw, so the inverse never reaches its pole at size.
  if (distance >= shownStart) return rawStart + (distance - shownStart);

  return (RUBBER_STIFFNESS * distance * size) / (size - distance);
};
