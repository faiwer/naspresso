import { type Velocity } from "../velocity";
import { clampPan, type Pan } from "./zoomPan";

export const startInertia = (origin: Pan, velocity: Velocity, limit: Pan) => {
  const speed = Math.hypot(velocity.x, velocity.y);

  // Too slow to bother with inertia.
  if (speed < LAUNCH_SPEED) return null;

  const factor = Math.min(1, MAX_SPEED / speed);
  const vx = velocity.x * factor;
  const vy = velocity.y * factor;

  return function samplePanInertia(elapsedMs: number) {
    const decay = Math.exp(-elapsedMs / DECAY_MS);
    // Integrate from release so dropped frames don't change the trajectory.
    const travel = DECAY_MS * (1 - decay);
    const pan = clampPan(
      {
        x: origin.x + vx * travel,
        y: origin.y + vy * travel,
      },
      limit,
    );
    const remainingX = pan.x * Math.sign(vx) >= limit.x ? 0 : vx;
    const remainingY = pan.y * Math.sign(vy) >= limit.y ? 0 : vy;
    const done = Math.hypot(remainingX, remainingY) * decay <= STOP_SPEED;

    return { pan, done };
  };
};

/** Time in milliseconds for speed to drop to 37% of its initial value;
 * larger values let the picture coast farther and longer. */
const DECAY_MS = 250;

/** Minimum release speed in CSS px/ms to start inertia, so slow adjustments
 * stop where the finger lifts. */
const LAUNCH_SPEED = 0.1;

/** Maximum initial speed in CSS px/ms, applied to the combined X and Y
 * velocity so fast flicks keep their direction. */
const MAX_SPEED = 10;

/** Stop the animation when speed along the unblocked axes falls to this
 * many CSS px/ms or less, avoiding a long tail of barely visible motion. */
const STOP_SPEED = 0.01;
