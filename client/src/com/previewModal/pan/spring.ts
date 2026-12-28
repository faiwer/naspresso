import { asFitRelativeScale } from "../scales";
import { SETTLE_MS } from "../swipe/gesture";
import { asPan, type ZoomPan } from "./zoomPan";

/** Eases raw scale and pan from where the fingers left them to `to`. */
export const startSpring = (from: ZoomPan, to: ZoomPan) =>
  function sampleSpring(elapsedMs: number) {
    if (elapsedMs >= SETTLE_MS) return { zoomPan: to, done: true };

    const progress = easeOut(elapsedMs / SETTLE_MS);
    const mix = (start: number, end: number) =>
      start + (end - start) * progress;
    const zoomPan: ZoomPan = {
      scale: asFitRelativeScale(mix(from.scale, to.scale)),
      pan: asPan(mix(from.pan.x, to.pan.x), mix(from.pan.y, to.pan.y)),
    };
    return { zoomPan, done: false };
  };

const easeOut = (progress: number): number => 1 - (1 - progress) ** 2;
