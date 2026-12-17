import { RingBuffer } from "../../../core/helpers/RingBuffer";
import { DRAG_THRESHOLD_PX } from "./gesture";

export type Drag = {
  /** Touch this drag follows. Other pointers are ignored. */
  pointerId: number;
  /** `clientX` where the finger went down. Travel is measured from here. */
  startX: number;
  /** Recent horizontal positions and timestamps used to estimate release velocity. */
  samples: RingBuffer<Sample>;
  /** The finger has moved at least {@link DRAG_THRESHOLD_PX}, so this is a drag. */
  pastThreshold: boolean;
};

export const startDrag = (event: PointerEvent): Drag => {
  const samples = new RingBuffer<Sample>(SAMPLE_CAPACITY);
  samples.push({ x: event.clientX, time: event.timeStamp });
  return {
    pointerId: event.pointerId,
    startX: event.clientX,
    samples,
    pastThreshold: false,
  };
};

/** The latest sample, including travel from the drag's start. */
export const sampleDrag = (
  drag: Drag,
  event: PointerEvent,
): { drag: Drag; dx: number } => {
  const dx = event.clientX - drag.startX;
  drag.samples.push({ x: event.clientX, time: event.timeStamp });
  return {
    dx,
    drag: {
      ...drag,
      pastThreshold: drag.pastThreshold || Math.abs(dx) >= DRAG_THRESHOLD_PX,
    },
  };
};

/** Total travel and average horizontal velocity over the last part of the swipe. */
export const sampleRelease = (
  drag: Drag,
  event: PointerEvent,
): { dx: number; velocityX: number } => {
  const dx = event.clientX - drag.startX;

  // Pointerup can repeat the last move's position even during a fast flick.
  const cutoff = event.timeStamp - VELOCITY_WINDOW_MS;
  let first = drag.samples.first();
  while (first && first.time < cutoff) {
    drag.samples.shift();
    first = drag.samples.first();
  }

  if (!first) return { dx, velocityX: 0 };

  const dt = event.timeStamp - first.time;
  return { dx, velocityX: dt > 0 ? (event.clientX - first.x) / dt : 0 };
};

type Sample = { x: number; time: number };

const VELOCITY_WINDOW_MS = 80;
// At 240 Hz the window holds about 20 samples.
const SAMPLE_CAPACITY = 32;
