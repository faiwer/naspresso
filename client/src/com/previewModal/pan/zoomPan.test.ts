import { describe, expect, it } from "vitest";

import {
  getCenterFrameTransform,
  clampPan,
  clampScale,
  clampZoomPan,
  focalPan,
  getMaxScale,
  getPanLimit,
  pinchZoom,
  type Pan,
} from "./zoomPan";

const fitted = { width: 800, height: 400 };
const viewport = { width: 800, height: 600 };
const center: Pan = { x: 400, y: 300 };

describe("getMaxScale", () => {
  it("is twice the file's pixels relative to the fitted box", () => {
    expect(getMaxScale(4000, 1000)).toBe(8);
  });

  it("is 2 when the picture already fits", () => {
    expect(getMaxScale(400, 400)).toBe(2);
  });

  it("stays at 1 when a dimension is missing", () => {
    expect(getMaxScale(0, 100)).toBe(1);
    expect(getMaxScale(100, 0)).toBe(1);
  });
});

describe("clampScale", () => {
  it("holds the ends", () => {
    expect(clampScale(0.4, 8)).toBe(1);
    expect(clampScale(9, 8)).toBe(8);
    expect(clampScale(2, 8)).toBe(2);
  });
});

describe("getPanLimit", () => {
  it("is zero while the picture fits", () => {
    expect(getPanLimit(fitted, viewport, 1)).toEqual({ x: 0, y: 0 });
  });

  it("is half the overflow past the viewport", () => {
    expect(getPanLimit(fitted, viewport, 2)).toEqual({ x: 400, y: 100 });
  });
});

describe("clampPan", () => {
  it("keeps the picture inside the overflow", () => {
    expect(clampPan({ x: 900, y: -40 }, { x: 400, y: 100 })).toEqual({
      x: 400,
      y: -40,
    });
  });
});

describe("focalPan", () => {
  it("keeps the focal point still as the scale doubles", () => {
    expect(focalPan({ x: 0, y: 0 }, 1, 2, { x: 500, y: 300 }, center)).toEqual({
      x: -100,
      y: 0,
    });
  });

  it("leaves the pan alone when the scale does not change", () => {
    expect(focalPan({ x: 12, y: -4 }, 2, 2, { x: 10, y: 10 }, center)).toEqual({
      x: 12,
      y: -4,
    });
  });
});

describe("pinchZoom", () => {
  const start = {
    scale: 1,
    pan: { x: 0, y: 0 },
    midpoint: center,
    distance: 100,
  };

  it("zooms around the midpoint", () => {
    expect(
      pinchZoom(
        { ...start, midpoint: { x: 500, y: 300 } },
        { midpoint: { x: 500, y: 300 }, distance: 200 },
        8,
        fitted,
        viewport,
        center,
      ),
    ).toEqual({ scale: 2, pan: { x: -100, y: 0 } });
  });

  it("follows a midpoint that moves without spreading", () => {
    expect(
      pinchZoom(
        { ...start, scale: 2, pan: { x: 0, y: 0 } },
        { midpoint: { x: center.x + 50, y: center.y }, distance: 100 },
        8,
        fitted,
        viewport,
        center,
      ).pan,
    ).toEqual({ x: 50, y: 0 });
  });

  it("holds the scale at the ends", () => {
    expect(
      pinchZoom(
        start,
        { midpoint: center, distance: 20 },
        8,
        fitted,
        viewport,
        center,
      ).scale,
    ).toBe(1);
    expect(
      pinchZoom(
        start,
        { midpoint: center, distance: 10_000 },
        4,
        fitted,
        viewport,
        center,
      ).scale,
    ).toBe(4);
  });
});

describe("clampZoom", () => {
  it("pulls a leftover pan back when the scale no longer overflows", () => {
    expect(
      clampZoomPan({ scale: 4, pan: { x: 200, y: 80 } }, 1, fitted, viewport),
    ).toEqual({ scale: 1, pan: { x: 0, y: 0 } });
  });
});

describe("centerTransform", () => {
  it("leaves the resting picture to the stylesheet", () => {
    expect(
      getCenterFrameTransform({ scale: 1, pan: { x: 0, y: 0 } }),
    ).toBeNull();
  });

  it("centers first, then scales, with the pan in screen pixels", () => {
    expect(getCenterFrameTransform({ scale: 2, pan: { x: 10, y: -4 } })).toBe(
      "translate(calc(-50% + 10px), calc(-50% - 4px)) scale(2)",
    );
  });
});
