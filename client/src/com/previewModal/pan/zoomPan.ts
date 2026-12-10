export type Pan = { x: number; y: number };

export type ZoomPan = {
  scale: number;
  pan: Pan;
};

export type Size = { width: number; height: number };

/** `1` is the fitted box. The cap is twice the file's own pixels. */
export const getMaxScale = (
  naturalWidth: number,
  fittedWidth: number,
): number => {
  // Styles are not yet loaded?
  if (naturalWidth <= 0 || fittedWidth <= 0) return 1;

  // Maximum scale is 2x the natural width.
  return Math.max(1, (2 * naturalWidth) / fittedWidth);
};

/** Hard clamp. Rubber-banding past the minimum is a later iteration. */
export const clampScale = (scale: number, maxScale: number): number =>
  Math.min(Math.max(scale, 1), maxScale);

/**
 * How far the picture may slide. `0` when that axis still fits the viewport.
 * Positive `x` moves the picture right.
 */
export const getPanLimit = (
  fitted: Size,
  viewport: Size,
  scale: number,
): Pan => ({
  x: Math.max(0, (fitted.width * scale - viewport.width) / 2),
  y: Math.max(0, (fitted.height * scale - viewport.height) / 2),
});

export const clampPan = (pan: Pan, limit: Pan): Pan => ({
  x: clamp(pan.x, -limit.x, limit.x),
  y: clamp(pan.y, -limit.y, limit.y),
});

export const clampZoomPan = (
  zoomPan: ZoomPan,
  maxScale: number,
  fitted: Size,
  viewport: Size,
): ZoomPan => {
  const scale = clampScale(zoomPan.scale, maxScale);
  return {
    scale,
    // Disallow panning the picture in a way it opens an extra gap from the edge.
    pan: clampPan(zoomPan.pan, getPanLimit(fitted, viewport, scale)),
  };
};

/**
 * Translation that keeps the image point under `focal` still while the scale
 * changes. `focal` and `viewportCenter` are in the same screen space.
 */
export const focalPan = (
  pan: Pan,
  scale: number,
  nextScale: number,
  focal: Pan,
  viewportCenter: Pan,
): Pan => {
  if (scale === 0) return pan;

  const ratio = nextScale / scale;
  return {
    x: (focal.x - viewportCenter.x) * (1 - ratio) + pan.x * ratio,
    y: (focal.y - viewportCenter.y) * (1 - ratio) + pan.y * ratio,
  };
};

/**
 * Scale and pan for one pinch sample, measured from the moment the second
 * finger landed. The midpoint's travel is applied after the zoom, then clamped.
 */
export const pinchZoom = (
  start: ZoomPan & { midpoint: Pan; distance: number },
  sample: { midpoint: Pan; distance: number },
  maxScale: number,
  fitted: Size,
  viewport: Size,
): ZoomPan => {
  const raw =
    start.distance > 0
      ? start.scale * (sample.distance / start.distance)
      : start.scale;
  const scale = clampScale(raw, maxScale);
  // The viewport fills the window with no margin or padding, so its center
  // in client pixels is half its size.
  const viewportCenter = { x: viewport.width / 2, y: viewport.height / 2 };
  const scaled = focalPan(
    start.pan,
    start.scale,
    scale,
    start.midpoint,
    viewportCenter,
  );

  return {
    scale,
    pan: clampPan(
      {
        x: scaled.x + sample.midpoint.x - start.midpoint.x,
        y: scaled.y + sample.midpoint.y - start.midpoint.y,
      },
      getPanLimit(fitted, viewport, scale),
    ),
  };
};

/** Inline transform for the center frame. `null` leaves the CSS centering in place. */
export const getCenterFrameTransform = ({
  scale,
  pan,
}: ZoomPan): string | null => {
  // No transform needed.
  if (scale === 1 && pan.x === 0 && pan.y === 0) return null;

  return `translate(${axis(pan.x)}, ${axis(pan.y)}) scale(${scale})`;
};

const axis = (offsetPx: number): string => {
  const px = Math.abs(offsetPx);
  // -50% is just to center the picture within the viewport.
  return offsetPx < 0 ? `calc(-50% - ${px}px)` : `calc(-50% + ${px}px)`;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);
