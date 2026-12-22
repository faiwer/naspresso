import { describe, expect, it } from "vitest";

import { asCssPixels, asCssPixelsPerMs } from "../pixels";
import { rubberBand } from "../rubberBand";
import {
  commitTranslate,
  getCommitDelta,
  dragTranslate,
  FLICK_MS,
  neighborShift,
  SNAP_FRACTION,
  getSnapDistance,
} from "./gesture";

const wide = asCssPixels(1280);

describe("snapDistance", () => {
  it("is the viewport width when the current image fills it", () => {
    expect(getSnapDistance(wide, asCssPixels(500))).toBe(890);
    expect(getSnapDistance(wide, wide)).toBe(1280);
  });
});

describe("rubberBand", () => {
  it("stays below the viewport size", () => {
    expect(rubberBand(10_000, 1280)).toBeLessThan(1280);
    expect(rubberBand(0, 1280)).toBe(0);
  });
});

describe("dragTranslate", () => {
  it("follows the finger until the current image is fully off screen", () => {
    expect(dragTranslate(asCssPixels(-400), wide, wide, true)).toBe(-400);
  });

  it("resists past the snap distance", () => {
    const snap = getSnapDistance(wide, wide);
    const translate = dragTranslate(
      asCssPixels(-(snap + 200)),
      wide,
      wide,
      true,
    );
    expect(translate).toBeLessThan(-snap);
    expect(translate).toBeGreaterThan(-(snap + 200));
  });

  it("resists the whole drag when there is no neighbor", () => {
    expect(dragTranslate(asCssPixels(-200), wide, wide, false)).toBeCloseTo(
      -rubberBand(200, 1280),
    );
  });
});

describe("neighborShift", () => {
  const current = asCssPixels(924);
  const next = asCssPixels(740);

  it("lands a narrower next image centered as the current one leaves", () => {
    const viewport = asCssPixels(1561);
    const snap = getSnapDistance(viewport, current);
    const translate = asCssPixels(-snap);
    const shift = neighborShift(translate, snap, current, next, "right");
    const currentRight = (viewport + current) / 2 + translate;
    const nextLeft = viewport + shift + translate;
    expect(currentRight).toBeCloseTo(0);
    expect(nextLeft).toBeCloseTo((viewport - next) / 2);
  });

  it("stays flush while the track has not moved", () => {
    const snap = asCssPixels(1000);
    expect(neighborShift(asCssPixels(0), snap, current, next, "right")).toBe(0);
    expect(neighborShift(asCssPixels(0), snap, current, next, "left")).toBe(0);
  });
});

describe("commitTranslate", () => {
  it("moves the track so the chosen neighbor lands in the center", () => {
    const snap = asCssPixels(890);
    expect(commitTranslate(1, snap)).toBe(-890);
    expect(commitTranslate(-1, snap)).toBe(890);
  });
});

describe("commitDelta", () => {
  const snap = getSnapDistance(wide, wide);
  const line = snap * SNAP_FRACTION;
  const stationary = asCssPixelsPerMs(0);

  it("commits a slow finger that crossed the line", () => {
    expect(getCommitDelta(asCssPixels(-(line + 1)), stationary, snap)).toBe(1);
    expect(getCommitDelta(asCssPixels(line + 1), stationary, snap)).toBe(-1);
  });

  it("rolls back a slow finger that stopped short", () => {
    expect(getCommitDelta(asCssPixels(-(line - 1)), stationary, snap)).toBe(0);
  });

  it("commits a flick that stopped short of the line", () => {
    const dx = -40;
    const velocityX = asCssPixelsPerMs(-((line - dx) / FLICK_MS));
    expect(getCommitDelta(asCssPixels(dx), velocityX, snap)).toBe(1);
  });

  it("ignores speed toward the starting photo", () => {
    expect(getCommitDelta(asCssPixels(-40), asCssPixelsPerMs(5), snap)).toBe(0);
  });

  it("rolls back at the end of the list", () => {
    expect(getCommitDelta(asCssPixels(-400), asCssPixelsPerMs(-5), null)).toBe(
      0,
    );
  });
});
