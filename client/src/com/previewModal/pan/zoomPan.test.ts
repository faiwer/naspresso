import { describe, expect, it } from "vitest";

import { rubberBand } from "../rubberBand";
import {
  getCenterFrameTransform,
  clampPan,
  clampScale,
  clampZoomPan,
  focalPan,
  getMaxScale,
  getPanLimit,
  pinchZoom,
  rubberPan,
  rubberScale,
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

describe("rubberScale", () => {
  it("leaves a scale inside the legal range unchanged", () => {
    expect(rubberScale(1, 8)).toBe(1);
    expect(rubberScale(2, 8)).toBe(2);
    expect(rubberScale(8, 8)).toBe(8);
  });

  it("slows down zooming below 1 or above maxScale", () => {
    expect(rubberScale(12, 8)).toBe(8 + rubberBand(4, 1));
    expect(rubberScale(0.2, 8)).toBe(1 - rubberBand(0.8, 1));
    expect(rubberScale(12, 8)).toBeGreaterThan(8);
    expect(rubberScale(12, 8)).toBeLessThan(9);
    expect(rubberScale(0.2, 8)).toBeLessThan(1);
    expect(rubberScale(0.2, 8)).toBeGreaterThan(0);
  });
});

describe("rubberPan", () => {
  const limit = { x: 400, y: 100 };

  it("leaves a pan inside the limit unchanged", () => {
    expect(rubberPan({ x: 40, y: -10 }, limit, viewport)).toEqual({
      x: 40,
      y: -10,
    });
  });

  it("reduces only the part of the pan beyond the limit", () => {
    const shown = rubberPan({ x: 900, y: -40 }, limit, viewport);
    expect(shown.x).toBeGreaterThan(limit.x);
    expect(shown.x).toBeLessThan(900);
    expect(shown.y).toBe(-40);
    expect(shown.x).toBe(limit.x + rubberBand(500, viewport.width));
  });

  // Represents a zoomed-in picture that is wider than the viewport but still fits vertically
  it("allows some vertical movement even when the Y limit is zero", () => {
    const shown = rubberPan({ x: 0, y: 80 }, { x: 40, y: 0 }, viewport);
    expect(shown.y).toBeGreaterThan(0);
    expect(shown.y).toBeLessThan(80);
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
        viewport,
      ),
    ).toEqual({ scale: 2, pan: { x: -100, y: 0 } });
  });

  it("follows a midpoint that moves without spreading", () => {
    expect(
      pinchZoom(
        { ...start, scale: 2, pan: { x: 0, y: 0 } },
        { midpoint: { x: center.x + 50, y: center.y }, distance: 100 },
        8,
        viewport,
      ).pan,
    ).toEqual({ x: 50, y: 0 });
  });

  it("slows down pinch zoom below 1 or above maxScale", () => {
    const shrunk = pinchZoom(
      start,
      { midpoint: center, distance: 20 },
      8,
      viewport,
    );
    expect(shrunk.scale).toBe(rubberScale(0.2, 8));
    expect(shrunk.scale).toBeLessThan(1);
    expect(shrunk.scale).toBeGreaterThan(0.2);

    const grown = pinchZoom(
      start,
      { midpoint: center, distance: 10_000 },
      4,
      viewport,
    );
    expect(grown.scale).toBe(rubberScale(100, 4));
    expect(grown.scale).toBeGreaterThan(4);
    expect(grown.scale).toBeLessThan(100);
  });

  it("stores raw pan during a pinch and clamps it on release", () => {
    const stored = pinchZoom(
      { ...start, scale: 2 },
      { midpoint: { x: center.x + 500, y: center.y }, distance: 100 },
      8,
      viewport,
    );
    expect(stored.pan).toEqual({ x: 500, y: 0 });
    const limit = getPanLimit(fitted, viewport, stored.scale);
    const shown = rubberPan(stored.pan, limit, viewport);
    expect(shown.x).toBeGreaterThan(limit.x);
    expect(shown.x).toBeLessThan(stored.pan.x);
    expect(clampZoomPan(stored, 8, fitted, viewport)).toEqual({
      scale: 2,
      pan: { x: limit.x, y: 0 },
    });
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
      getCenterFrameTransform({ scale: 1, pan: { x: 0, y: 0 } }, false),
    ).toBeNull();
  });

  it("centers first, then scales, with the pan in screen pixels", () => {
    expect(
      getCenterFrameTransform({ scale: 2, pan: { x: 10, y: -4 } }, false),
    ).toBe("translate(calc(-50% + 10px), calc(-50% - 4px)) scale(2)");
  });

  it("returns a transform to animate back to zero pan and scale 1", () => {
    expect(
      getCenterFrameTransform({ scale: 1, pan: { x: 0, y: 0 } }, true),
    ).toBe("translate(calc(-50% + 0px), calc(-50% + 0px)) scale(1)");
  });
});
