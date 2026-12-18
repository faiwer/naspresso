import { RingBuffer } from "../../core/helpers/RingBuffer";

/** Screen pixels per millisecond. */
export type Velocity = { x: number; y: number };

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
      return { x: 0, y: 0 };
    }

    const dt = event.timeStamp - first.time;

    return {
      x: (event.clientX - first.x) / dt,
      y: (event.clientY - first.y) / dt,
    };
  };

  return { record, release };
};

type Sample = { x: number; y: number; time: number };

const VELOCITY_WINDOW_MS = 80;
