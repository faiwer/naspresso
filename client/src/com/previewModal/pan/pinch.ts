import { pinchZoom, type Pan, type Size, type ZoomPan } from "./zoomPan";

export type PinchDrag = {
  kind: "pinch";
  start: ZoomPan & { midpoint: Pan; distance: number };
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
  maxScale: number,
  fitted: Size,
  viewport: Size & { element: HTMLElement },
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
    viewportCenter(viewport.element),
  );
};

const pointOf = (event: PointerEvent): Pan => ({
  x: event.clientX,
  y: event.clientY,
});

const getMidpoint = (a: Pan, b: Pan): Pan => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

const getDistance = (a: Pan, b: Pan): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

const viewportCenter = (element: HTMLElement): Pan => {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};
