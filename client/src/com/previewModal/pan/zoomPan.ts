import { asCssPixels, type CssPixels, type CssPixelSize } from "../pixels";
import { rubberBand, unrubberBand } from "../rubberBand";
import { asFitRelativeScale, type FitRelativeScale } from "../scales";

/** Two coordinates or offsets in CSS pixels. */
export type Pan = { x: CssPixels; y: CssPixels };

export const asPan = (x: number, y: number): Pan => ({
  x: asCssPixels(x),
  y: asCssPixels(y),
});

export type ZoomPan = {
  scale: FitRelativeScale;
  pan: Pan;
};

/** The legal scale. A gesture may rubber past these ends. */
export const clampScale = (
  scale: FitRelativeScale,
  maxScale: FitRelativeScale,
): FitRelativeScale =>
  asFitRelativeScale(Math.min(Math.max(scale, 1), maxScale));

/**
 * Resist zooming beyond the legal scale range. Either end gives a quarter
 * of its scale as headroom: zooming out approaches 0.75, zooming in
 * approaches `maxScale * 1.25`.
 */
export const rubberScale = (
  scale: FitRelativeScale,
  maxScale: FitRelativeScale,
): FitRelativeScale => {
  if (scale > maxScale) {
    return asFitRelativeScale(
      maxScale + rubberBand(scale - maxScale, maxScale / 4),
    );
  }
  if (scale < 1) {
    return asFitRelativeScale(1 - rubberBand(1 - scale, 1));
  }
  return scale;
};

/**
 * How far the picture may slide. `0` when that axis still fits the viewport.
 * Positive `x` moves the picture right.
 */
export const getPanLimit = (
  fitted: CssPixelSize,
  viewport: CssPixelSize,
  scale: FitRelativeScale,
): Pan =>
  asPan(
    Math.max(0, (fitted.width * scale - viewport.width) / 2),
    Math.max(0, (fitted.height * scale - viewport.height) / 2),
  );

export const clampPan = (pan: Pan, limit: Pan): Pan =>
  asPan(clamp(pan.x, -limit.x, limit.x), clamp(pan.y, -limit.y, limit.y));

/** Pan past the limit, resisted. Inside the limit the pan is unchanged. */
export const rubberPan = (pan: Pan, limit: Pan, viewport: CssPixelSize): Pan =>
  asPan(
    rubberAxis(pan.x, limit.x, viewport.width),
    rubberAxis(pan.y, limit.y, viewport.height),
  );

/** Pan limits depend on the displayed scale, not the raw pinch distance. */
export const rubberZoomPan = (
  zoomPan: ZoomPan,
  maxScale: FitRelativeScale,
  fitted: CssPixelSize,
  viewport: CssPixelSize,
): ZoomPan => {
  const scale = rubberScale(zoomPan.scale, maxScale);
  return {
    scale,
    pan: rubberPan(zoomPan.pan, getPanLimit(fitted, viewport, scale), viewport),
  };
};

export const clampZoomPan = (
  zoomPan: ZoomPan,
  maxScale: FitRelativeScale,
  fitted: CssPixelSize,
  viewport: CssPixelSize,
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
  scale: FitRelativeScale,
  nextScale: FitRelativeScale,
  focal: Pan,
  viewportCenter: Pan,
): Pan => {
  if (scale === 0) return pan;

  const ratio = nextScale / scale;
  return asPan(
    (focal.x - viewportCenter.x) * (1 - ratio) + pan.x * ratio,
    (focal.y - viewportCenter.y) * (1 - ratio) + pan.y * ratio,
  );
};

/**
 * Zoom to the clamped scale, keeping the image point under `focal` stationary
 * as far as the pan limits allow.
 */
export const zoomAt = (
  current: ZoomPan,
  requestedScale: FitRelativeScale,
  focal: Pan,
  maxScale: FitRelativeScale,
  fitted: CssPixelSize,
  viewport: CssPixelSize,
): ZoomPan => {
  const scale = clampScale(requestedScale, maxScale);
  if (scale === current.scale) return current;

  const center = asPan(viewport.width / 2, viewport.height / 2);
  const pan = focalPan(current.pan, current.scale, scale, focal, center);
  return { scale, pan: clampPan(pan, getPanLimit(fitted, viewport, scale)) };
};

/** Raw scale and pan relative to the moment the second finger landed. */
export const pinchZoom = (
  start: ZoomPan & { midpoint: Pan; distance: CssPixels },
  sample: { midpoint: Pan; distance: CssPixels },
  maxScale: FitRelativeScale,
  fitted: CssPixelSize,
  viewport: CssPixelSize,
): ZoomPan => {
  const rawScale =
    start.distance > 0
      ? asFitRelativeScale(start.scale * (sample.distance / start.distance))
      : start.scale;

  // The viewport fills the window with no margin or padding, so its center
  // in client pixels is half its size.
  const viewportCenter = asPan(viewport.width / 2, viewport.height / 2);
  const startScale = rubberScale(start.scale, maxScale);
  const startLimit = getPanLimit(fitted, viewport, startScale);
  const scale = rubberScale(rawScale, maxScale);
  const limit = getPanLimit(fitted, viewport, scale);

  // The point under the fingers depends on the visible pan and scale.
  const scaled = focalPan(
    rubberPan(start.pan, startLimit, viewport),
    startScale,
    scale,
    start.midpoint,
    viewportCenter,
  );

  // Restore raw pan before adding the fingers' movement so it still meets resistance.
  const x = unrubberAxis(
    scaled.x,
    limit.x,
    viewport.width,
    start.pan.x,
    startLimit.x,
  );
  const y = unrubberAxis(
    scaled.y,
    limit.y,
    viewport.height,
    start.pan.y,
    startLimit.y,
  );
  return {
    scale: rawScale,
    pan: asPan(
      x + sample.midpoint.x - start.midpoint.x,
      y + sample.midpoint.y - start.midpoint.y,
    ),
  };
};

/**
 * Inline CSS-transform value for the center frame. `null` leaves the CSS
 * centering in place. The center frame handle only the pinch+pan & pan
 * gestures. It doesn't do anything for the swipe gesture.
 */
export const getCenterFrameTransform = (
  { scale, pan }: ZoomPan,
  zoomPanReleasing: boolean,
): string | null => {
  if (scale === 1 && pan.x === 0 && pan.y === 0) {
    return zoomPanReleasing
      ? // Case 1: Zoom < 1. Pan can be anything. The user released the
        //         pinch+pan gesture. It's not a legal state, so we land the
        //         spring animation to the rest position.
        // Case 2: Pan != 0;0, Zoom = 1. The user released the gesture with
        //         illegal pan values. Land the spring to the rest position.
        `translate(${axis(0)}, ${axis(0)}) scale(1)`
      : // No pan and no zoom is set;
        // The zoom/pan spring is not running.
        null;
  }

  // Four scenarios:
  // 1. Case 4: Scale > 1. The user released the pinch/pan gesture. Either scale
  //    is bigger than the max scale or/and the pan goes beyound possible
  //    bounndaries. Thus we show the spring animation. Both scale and pan lands
  //    to the nearest legal values.
  // 2. Case 5: Two fingers gesture is ongoing (pinch + pan). Either pan != 0;0
  //    and/or scale != 1.
  // 3. Case 6: One finger gesture is ongoing (pan). Pan can be anything, zoom
  //    is always > 1. Show the intermediate values.
  // 4. Case 7: There was a pinch/pan gesture that finished with non default
  //    values. Just keep showing them.
  return `translate(${axis(pan.x)}, ${axis(pan.y)}) scale(${scale})`;
};

const rubberAxis = (value: number, limit: number, size: number): number => {
  const overflow = Math.abs(value) - limit;
  if (overflow <= 0) return value;

  const sign = Math.sign(value);
  return sign * (limit + rubberBand(overflow, size));
};

const unrubberAxis = (
  value: number,
  limit: number,
  size: number,
  start: number,
  startLimit: number,
): number => {
  const overflow = Math.abs(value) - limit;
  if (overflow <= 0) return value;

  // Crossing to the opposite edge creates entirely new overflow.
  const sign = Math.sign(value);
  const rawStart = sign * start - startLimit;
  if (rawStart <= 0) return value;

  return sign * (limit + unrubberBand(overflow, size, rawStart));
};

const axis = (offsetPx: number): string => {
  const px = Math.abs(offsetPx);
  // -50% is just to center the picture within the viewport.
  return offsetPx < 0 ? `calc(-50% - ${px}px)` : `calc(-50% + ${px}px)`;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);
