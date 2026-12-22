import { describe, expect, it } from "vitest";

import { asCssPixels } from "../pixels";
import { getCommitDelta } from "./gesture";
import { sampleDrag, sampleRelease, startDrag } from "./pointer";

describe("sampleRelease", () => {
  // With a 400px snap distance, a 30px drag needs speed to reach the 40px threshold.
  const snapDistance = asCssPixels(400);

  it("commits a short flick when pointerup repeats the last move's position", () => {
    const start = startDrag(pointer(200, 0));
    const { drag } = sampleDrag(start, pointer(170, 16));

    // The finger lifted just 2ms after moving 30px to the left.
    const { dx, velocityXPerMs } = sampleRelease(drag, pointer(170, 18));
    expect(getCommitDelta(dx, velocityXPerMs, snapDistance)).toBe(1);
    expect(velocityXPerMs).toBeCloseTo(-30 / 18);
  });

  it("rolls back the same short flick if the finger pauses before lifting", () => {
    const start = startDrag(pointer(200, 0));
    const { drag } = sampleDrag(start, pointer(170, 16));

    // No further pointermove events arrive during the 200ms pause.
    const { dx, velocityXPerMs } = sampleRelease(drag, pointer(170, 216));
    expect(velocityXPerMs).toBe(0);
    expect(getCommitDelta(dx, velocityXPerMs, snapDistance)).toBe(0);
  });

  it("includes a sample exactly 80ms before release but excludes older ones", () => {
    const start = startDrag(pointer(200, 0));
    const { drag } = sampleDrag(start, pointer(190, 1));

    const { velocityXPerMs } = sampleRelease(drag, pointer(170, 81));
    expect(velocityXPerMs).toBe(-20 / 80);
  });

  it("reports zero speed when all events have the same timestamp", () => {
    const start = startDrag(pointer(200, 0));
    const { drag } = sampleDrag(start, pointer(175, 0));

    expect(sampleRelease(drag, pointer(170, 0)).velocityXPerMs).toBe(0);
  });

  it("measures a late flick from recent movement, not the start of the drag", () => {
    const start = startDrag(pointer(200, 0));
    const slow = sampleDrag(start, pointer(190, 500));
    const fast = sampleDrag(slow.drag, pointer(175, 516));

    // Only the last 20px happened in the 80ms window, including 5px on release.
    const { dx, velocityXPerMs } = sampleRelease(fast.drag, pointer(170, 536));
    expect(dx).toBe(-30);
    expect(velocityXPerMs).toBeCloseTo(-20 / 36);
    expect(getCommitDelta(dx, velocityXPerMs, snapDistance)).toBe(1);
  });
});

const pointer = (clientX: number, timeStamp: number): PointerEvent => {
  const event = new PointerEvent("pointermove", { clientX, pointerId: 1 });
  Object.defineProperty(event, "timeStamp", { value: timeStamp });
  return event;
};
