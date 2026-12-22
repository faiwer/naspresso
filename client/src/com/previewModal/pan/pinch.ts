import { asCssPixels, type CssPixels, type CssPixelSize } from "../pixels";
import type { FitRelativeScale } from "../scales";
import { asPan, pinchZoom, type Pan, type ZoomPan } from "./zoomPan";

export type PinchDrag = {
  kind: "pinch";
  start: ZoomPan & { midpoint: Pan; distance: CssPixels };
};

export const startPinchGesture = (
  zoom: ZoomPan,
  first: PointerEvent,
  second: PointerEvent,
): PinchDrag => ({
  kind: "pinch",
  start: {
    ...zoom,
    midpoint: getMidpoint(pointOf(first), pointOf(second)),
    distance: getDistance(pointOf(first), pointOf(second)),
  },
});

/** The zoom for the two fingers still in `pointers`. */
export const calcPinchBy = (
  drag: PinchDrag,
  pointers: Map<number, PointerEvent>,
  maxScale: FitRelativeScale,
  fitted: CssPixelSize,
  viewport: CssPixelSize,
): ZoomPan => {
  const [first, second] = [...pointers.values()];
  const firstPoint = pointOf(first);
  const secondPoint = pointOf(second);

  return pinchZoom(
    drag.start,
    {
      midpoint: getMidpoint(firstPoint, secondPoint),
      distance: getDistance(firstPoint, secondPoint),
    },
    maxScale,
    fitted,
    viewport,
  );
};

const pointOf = (event: PointerEvent): Pan =>
  asPan(event.clientX, event.clientY);

const getMidpoint = (a: Pan, b: Pan): Pan =>
  asPan((a.x + b.x) / 2, (a.y + b.y) / 2);

const getDistance = (a: Pan, b: Pan): CssPixels =>
  asCssPixels(Math.hypot(a.x - b.x, a.y - b.y));
