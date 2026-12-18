import { trackVelocity, type VelocityTracker } from "../velocity";
import { DRAG_THRESHOLD_PX } from "./gesture";

export type Drag = {
  /** Touch this drag follows. Other pointers are ignored. */
  pointerId: number;
  /** `clientX` where the finger went down. Travel is measured from here. */
  startX: number;
  velocity: VelocityTracker;
  /** The finger has moved at least {@link DRAG_THRESHOLD_PX}, so this is a drag. */
  pastThreshold: boolean;
};

export const startDrag = (event: PointerEvent): Drag => {
  return {
    pointerId: event.pointerId,
    startX: event.clientX,
    velocity: trackVelocity(event),
    pastThreshold: false,
  };
};

/** The latest sample, including travel from the drag's start. */
export const sampleDrag = (
  drag: Drag,
  event: PointerEvent,
): { drag: Drag; dx: number } => {
  const dx = event.clientX - drag.startX;
  drag.velocity.record(event);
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
  return {
    dx: event.clientX - drag.startX,
    velocityX: drag.velocity.release(event).x,
  };
};
