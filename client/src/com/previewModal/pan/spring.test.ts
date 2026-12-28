import { describe, expect, it } from "vitest";

import { asFitRelativeScale } from "../scales";
import { SETTLE_MS } from "../swipe/gesture";
import { startSpring } from "./spring";
import { asPan } from "./zoomPan";

describe("zoom-pan spring", () => {
  const from = { scale: asFitRelativeScale(5), pan: asPan(300, -80) };
  const to = { scale: asFitRelativeScale(4), pan: asPan(200, 0) };

  it("starts at the release point and lands exactly on the target", () => {
    const sample = startSpring(from, to);
    expect(sample(0)).toEqual({ zoomPan: from, done: false });
    expect(sample(SETTLE_MS)).toEqual({ zoomPan: to, done: true });

    // A late frame must not overshoot the target.
    expect(sample(SETTLE_MS * 10)).toEqual({ zoomPan: to, done: true });
  });

  it("moves scale and pan together, slowing down towards the target", () => {
    const { zoomPan, done } = startSpring(from, to)(SETTLE_MS / 2);

    // Half the time covers three quarters of the way on every axis.
    expect(done).toBe(false);
    expect(zoomPan.scale).toBeCloseTo(4.25);
    expect(zoomPan.pan.x).toBeCloseTo(225);
    expect(zoomPan.pan.y).toBeCloseTo(-20);
  });
});
