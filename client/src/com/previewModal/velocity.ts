import { RingBuffer } from "../../core/helpers/RingBuffer";
import { asCssPixelsPerMs, type CssPixelsPerMs } from "./pixels";

export type Velocity = { x: CssPixelsPerMs; y: CssPixelsPerMs };

export type VelocityTracker = {
  record: (event: PointerEvent, timeStamp?: number) => void;
  release: (event: PointerEvent) => Velocity;
};

export const trackVelocity = (
  start: PointerEvent,
  time = start.timeStamp,
): VelocityTracker => {
  // At 240 Hz the window holds about 20 samples.
  const samples = new RingBuffer<Sample>(32);

  const record = (event: PointerEvent, timeStamp = event.timeStamp) => {
    samples.push({ x: event.clientX, y: event.clientY, time: timeStamp });
  };

  record(start, time);

  const release = (event: PointerEvent): Velocity => {
    // Pointerup can repeat the last move's position even during a fast flick.
    const cutoff = event.timeStamp - VELOCITY_WINDOW_MS;
    let first = samples.first();
    while (first && first.time < cutoff) {
      samples.shift();
      first = samples.first();
    }

    if (!first || event.timeStamp <= first.time) {
      return asVelocity(0, 0);
    }

    const dt = event.timeStamp - first.time;

    return asVelocity(
      (event.clientX - first.x) / dt,
      (event.clientY - first.y) / dt,
    );
  };

  return { record, release };
};

export const asVelocity = (x: number, y: number): Velocity => ({
  x: asCssPixelsPerMs(x),
  y: asCssPixelsPerMs(y),
});

type Sample = { x: number; y: number; time: number };

const VELOCITY_WINDOW_MS = 80;
