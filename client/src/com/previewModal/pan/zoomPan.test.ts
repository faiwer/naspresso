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
  rubberZoomPan,
  zoomAt,
  type Pan,
} from "./zoomPan";

const fitted = { width: 800, height: 400 };
const viewport = { width: 800, height: 600 };
const center: Pan = { x: 400, y: 300 };

describe("zoomAt", () => {
  it("anchors using the capped scale and centers axes that fit", () => {
    const rest = { scale: 1, pan: { x: 0, y: 0 } };
    const focal = { x: 500, y: 450 };
    const next = zoomAt(rest, 8, focal, 2, fitted, viewport);
    expect(next).toEqual({ scale: 2, pan: { x: -100, y: -100 } });
    expect(zoomAt(next, 3, center, 2, fitted, viewport)).toBe(next);
    expect(zoomAt(next, 0.1, focal, 2, fitted, viewport)).toEqual(rest);
  });
});

describe("getMaxScale", () => {
  it("is twice the file's pixels relative to the fitted box", () => {
    expect(getMaxScale(4000, 1000)).toBe(8);
  });

  it("is 2 when the picture already fits", () => {
    expect(getMaxScale(400, 400)).toBe(2);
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
    // A full doubling past the cap shows the same +25% a full pinch-in shows as −25%.
    expect(rubberScale(16, 8)).toBe(8 + rubberBand(8, 2));
    expect(rubberScale(0.2, 8)).toBe(1 - rubberBand(0.8, 1));
    expect(rubberScale(16, 8)).toBeGreaterThan(8);
    expect(rubberScale(16, 8)).toBeLessThan(10);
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

describe("rubberZoomPan", () => {
  it("uses the displayed scale to determine where pan resistance starts", () => {
    const raw = { scale: 3, pan: { x: 600, y: 0 } };
    const shown = rubberZoomPan(raw, 2, fitted, viewport);

    // The 1× overflow shows as 0.2, so the 1600px picture reads as 1760px wide
    // and the pan limit grows from 400px to 480px.
    expect(shown.scale).toBe(2.2);
    expect(shown.pan.x).toBeCloseTo(480 + rubberBand(120, viewport.width));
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
      ).pan,
    ).toEqual({ x: 50, y: 0 });
  });

  it("keeps the raw pinch scale below 1 and above maxScale", () => {
    const shrunk = pinchZoom(
      start,
      { midpoint: center, distance: 20 },
      8,
      fitted,
      viewport,
    );
    expect(shrunk.scale).toBe(0.2);

    const grown = pinchZoom(
      start,
      { midpoint: center, distance: 10_000 },
      4,
      fitted,
      viewport,
    );
    expect(grown.scale).toBe(100);
  });

  it("keeps an off-center pinch anchored when zooming past maxScale", () => {
    const midpoint = { x: center.x + 100, y: center.y };
    const stored = pinchZoom(
      { ...start, midpoint },
      { midpoint, distance: 300 },
      2,
      fitted,
      viewport,
    );

    // At the displayed scale of 2.2 the picture moves 120px left to keep the midpoint fixed.
    expect(stored).toEqual({ scale: 3, pan: { x: -120, y: 0 } });
  });

  // At 2x the vertical limit is 100px and the extra 200px show as 60px.
  const pastEdge = { ...start, scale: 2, pan: { x: 0, y: -300 } };

  it("continues from the raw pan when both fingers move together", () => {
    const stored = pinchZoom(
      pastEdge,
      { midpoint: { x: center.x, y: center.y + 20 }, distance: 100 },
      8,
      fitted,
      viewport,
    );
    expect(stored.pan.y).toBe(-280);
  });

  it("keeps the midpoint anchored while zooming in with the edge still visible", () => {
    const stored = pinchZoom(
      pastEdge,
      { midpoint: center, distance: 110 },
      8,
      fitted,
      viewport,
    );

    // The visible offset grows by 10% from 160px to 176px, still 36px past the edge.
    expect(rubberZoomPan(stored, 8, fitted, viewport).pan.y).toBeCloseTo(-176);
  });

  it("resists new overflow when zooming out shrinks the pan limit", () => {
    const stored = pinchZoom(
      pastEdge,
      { midpoint: center, distance: 75 },
      8,
      fitted,
      viewport,
    );

    // The limit drops to zero. Of the 120px focal offset, only the original
    // 60px were already resisted, so the other 60px add to the raw overflow.
    expect(stored.pan.y).toBe(-260);
    expect(rubberZoomPan(stored, 8, fitted, viewport).pan.y).toBe(
      -rubberBand(260, viewport.height),
    );
  });

  it("stores raw pan during a pinch and clamps it on release", () => {
    const stored = pinchZoom(
      { ...start, scale: 2 },
      { midpoint: { x: center.x + 500, y: center.y }, distance: 100 },
      8,
      fitted,
      viewport,
    );
    expect(stored.pan).toEqual({ x: 500, y: 0 });
    const limit = getPanLimit(fitted, viewport, stored.scale);
    const shown = rubberZoomPan(stored, 8, fitted, viewport);
    expect(shown.pan.x).toBeGreaterThan(limit.x);
    expect(shown.pan.x).toBeLessThan(stored.pan.x);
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
