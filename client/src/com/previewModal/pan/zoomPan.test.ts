import { describe, expect, it } from "vitest";

import { asCssPixels, asCssPixelSize } from "../pixels";
import { rubberBand } from "../rubberBand";
import { asFitRelativeScale } from "../scales";
import {
  asPan,
  getCenterFrameTransform,
  clampPan,
  clampScale,
  clampZoomPan,
  focalPan,
  getPanLimit,
  pinchZoom,
  rubberPan,
  rubberScale,
  rubberZoomPan,
  zoomAt,
} from "./zoomPan";

const fitted = asCssPixelSize({ width: 800, height: 400 });
const viewport = asCssPixelSize({ width: 800, height: 600 });
const center = asPan(400, 300);

describe("zoomAt", () => {
  it("anchors using the capped scale and centers axes that fit", () => {
    const rest = { scale: asFitRelativeScale(1), pan: asPan(0, 0) };
    const focal = asPan(500, 450);
    const next = zoomAt(
      rest,
      asFitRelativeScale(8),
      focal,
      asFitRelativeScale(2),
      fitted,
      viewport,
    );
    expect(next).toEqual({ scale: 2, pan: { x: -100, y: -100 } });
    expect(
      zoomAt(
        next,
        asFitRelativeScale(3),
        center,
        asFitRelativeScale(2),
        fitted,
        viewport,
      ),
    ).toBe(next);
    expect(
      zoomAt(
        next,
        asFitRelativeScale(0.1),
        focal,
        asFitRelativeScale(2),
        fitted,
        viewport,
      ),
    ).toEqual(rest);
  });
});

describe("clampScale", () => {
  it("holds the ends", () => {
    expect(clampScale(asFitRelativeScale(0.4), asFitRelativeScale(8))).toBe(1);
    expect(clampScale(asFitRelativeScale(9), asFitRelativeScale(8))).toBe(8);
    expect(clampScale(asFitRelativeScale(2), asFitRelativeScale(8))).toBe(2);
  });
});

describe("rubberScale", () => {
  it("leaves a scale inside the legal range unchanged", () => {
    expect(rubberScale(asFitRelativeScale(1), asFitRelativeScale(8))).toBe(1);
    expect(rubberScale(asFitRelativeScale(2), asFitRelativeScale(8))).toBe(2);
    expect(rubberScale(asFitRelativeScale(8), asFitRelativeScale(8))).toBe(8);
  });

  it("slows down zooming below 1 or above maxScale", () => {
    // A full doubling past the cap shows the same +25% a full pinch-in shows as −25%.
    expect(rubberScale(asFitRelativeScale(16), asFitRelativeScale(8))).toBe(
      8 + rubberBand(8, 2),
    );
    expect(rubberScale(asFitRelativeScale(0.2), asFitRelativeScale(8))).toBe(
      1 - rubberBand(0.8, 1),
    );
    expect(
      rubberScale(asFitRelativeScale(16), asFitRelativeScale(8)),
    ).toBeGreaterThan(8);
    expect(
      rubberScale(asFitRelativeScale(16), asFitRelativeScale(8)),
    ).toBeLessThan(10);
    expect(
      rubberScale(asFitRelativeScale(0.2), asFitRelativeScale(8)),
    ).toBeLessThan(1);
    expect(
      rubberScale(asFitRelativeScale(0.2), asFitRelativeScale(8)),
    ).toBeGreaterThan(0);
  });
});

describe("rubberPan", () => {
  const limit = asPan(400, 100);

  it("leaves a pan inside the limit unchanged", () => {
    expect(rubberPan(asPan(40, -10), limit, viewport)).toEqual({
      x: 40,
      y: -10,
    });
  });

  it("reduces only the part of the pan beyond the limit", () => {
    const shown = rubberPan(asPan(900, -40), limit, viewport);
    expect(shown.x).toBeGreaterThan(limit.x);
    expect(shown.x).toBeLessThan(900);
    expect(shown.y).toBe(-40);
    expect(shown.x).toBe(limit.x + rubberBand(500, viewport.width));
  });

  // Represents a zoomed-in picture that is wider than the viewport but still fits vertically
  it("allows some vertical movement even when the Y limit is zero", () => {
    const shown = rubberPan(asPan(0, 80), asPan(40, 0), viewport);
    expect(shown.y).toBeGreaterThan(0);
    expect(shown.y).toBeLessThan(80);
  });
});

describe("rubberZoomPan", () => {
  it("uses the displayed scale to determine where pan resistance starts", () => {
    const raw = { scale: asFitRelativeScale(3), pan: asPan(600, 0) };
    const shown = rubberZoomPan(raw, asFitRelativeScale(2), fitted, viewport);

    // The 1× overflow shows as 0.2, so the 1600px picture reads as 1760px wide
    // and the pan limit grows from 400px to 480px.
    expect(shown.scale).toBe(2.2);
    expect(shown.pan.x).toBeCloseTo(480 + rubberBand(120, viewport.width));
  });
});

describe("getPanLimit", () => {
  it("is zero while the picture fits", () => {
    expect(getPanLimit(fitted, viewport, asFitRelativeScale(1))).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("is half the overflow past the viewport", () => {
    expect(getPanLimit(fitted, viewport, asFitRelativeScale(2))).toEqual({
      x: 400,
      y: 100,
    });
  });
});

describe("clampPan", () => {
  it("keeps the picture inside the overflow", () => {
    expect(clampPan(asPan(900, -40), asPan(400, 100))).toEqual({
      x: 400,
      y: -40,
    });
  });
});

describe("focalPan", () => {
  it("keeps the focal point still as the scale doubles", () => {
    expect(
      focalPan(
        asPan(0, 0),
        asFitRelativeScale(1),
        asFitRelativeScale(2),
        asPan(500, 300),
        center,
      ),
    ).toEqual({
      x: -100,
      y: 0,
    });
  });

  it("leaves the pan alone when the scale does not change", () => {
    expect(
      focalPan(
        asPan(12, -4),
        asFitRelativeScale(2),
        asFitRelativeScale(2),
        asPan(10, 10),
        center,
      ),
    ).toEqual({
      x: 12,
      y: -4,
    });
  });
});

describe("pinchZoom", () => {
  const start = {
    scale: asFitRelativeScale(1),
    pan: asPan(0, 0),
    midpoint: center,
    distance: asCssPixels(100),
  };

  it("zooms around the midpoint", () => {
    expect(
      pinchZoom(
        { ...start, midpoint: asPan(500, 300) },
        { midpoint: asPan(500, 300), distance: asCssPixels(200) },
        asFitRelativeScale(8),
        fitted,
        viewport,
      ),
    ).toEqual({ scale: 2, pan: { x: -100, y: 0 } });
  });

  it("follows a midpoint that moves without spreading", () => {
    expect(
      pinchZoom(
        { ...start, scale: asFitRelativeScale(2), pan: asPan(0, 0) },
        {
          midpoint: asPan(center.x + 50, center.y),
          distance: asCssPixels(100),
        },
        asFitRelativeScale(8),
        fitted,
        viewport,
      ).pan,
    ).toEqual({ x: 50, y: 0 });
  });

  it("keeps the raw pinch scale below 1 and above maxScale", () => {
    const shrunk = pinchZoom(
      start,
      { midpoint: center, distance: asCssPixels(20) },
      asFitRelativeScale(8),
      fitted,
      viewport,
    );
    expect(shrunk.scale).toBe(0.2);

    const grown = pinchZoom(
      start,
      { midpoint: center, distance: asCssPixels(10_000) },
      asFitRelativeScale(4),
      fitted,
      viewport,
    );
    expect(grown.scale).toBe(100);
  });

  it("keeps an off-center pinch anchored when zooming past maxScale", () => {
    const midpoint = asPan(center.x + 100, center.y);
    const stored = pinchZoom(
      { ...start, midpoint },
      { midpoint, distance: asCssPixels(300) },
      asFitRelativeScale(2),
      fitted,
      viewport,
    );

    // At the displayed scale of 2.2 the picture moves 120px left to keep the midpoint fixed.
    expect(stored).toEqual({ scale: 3, pan: { x: -120, y: 0 } });
  });

  // At 2x the vertical limit is 100px and the extra 200px show as 60px.
  const pastEdge = {
    ...start,
    scale: asFitRelativeScale(2),
    pan: asPan(0, -300),
  };

  it("continues from the raw pan when both fingers move together", () => {
    const stored = pinchZoom(
      pastEdge,
      {
        midpoint: asPan(center.x, center.y + 20),
        distance: asCssPixels(100),
      },
      asFitRelativeScale(8),
      fitted,
      viewport,
    );
    expect(stored.pan.y).toBe(-280);
  });

  it("keeps the midpoint anchored while zooming in with the edge still visible", () => {
    const stored = pinchZoom(
      pastEdge,
      { midpoint: center, distance: asCssPixels(110) },
      asFitRelativeScale(8),
      fitted,
      viewport,
    );

    // The visible offset grows by 10% from 160px to 176px, still 36px past the edge.
    expect(
      rubberZoomPan(stored, asFitRelativeScale(8), fitted, viewport).pan.y,
    ).toBeCloseTo(-176);
  });

  it("resists new overflow when zooming out shrinks the pan limit", () => {
    const stored = pinchZoom(
      pastEdge,
      { midpoint: center, distance: asCssPixels(75) },
      asFitRelativeScale(8),
      fitted,
      viewport,
    );

    // The limit drops to zero. Of the 120px focal offset, only the original
    // 60px were already resisted, so the other 60px add to the raw overflow.
    expect(stored.pan.y).toBe(-260);
    expect(
      rubberZoomPan(stored, asFitRelativeScale(8), fitted, viewport).pan.y,
    ).toBe(-rubberBand(260, viewport.height));
  });

  it("stores raw pan during a pinch and clamps it on release", () => {
    const stored = pinchZoom(
      { ...start, scale: asFitRelativeScale(2) },
      {
        midpoint: asPan(center.x + 500, center.y),
        distance: asCssPixels(100),
      },
      asFitRelativeScale(8),
      fitted,
      viewport,
    );
    expect(stored.pan).toEqual({ x: 500, y: 0 });
    const limit = getPanLimit(fitted, viewport, stored.scale);
    const shown = rubberZoomPan(
      stored,
      asFitRelativeScale(8),
      fitted,
      viewport,
    );
    expect(shown.pan.x).toBeGreaterThan(limit.x);
    expect(shown.pan.x).toBeLessThan(stored.pan.x);
    expect(
      clampZoomPan(stored, asFitRelativeScale(8), fitted, viewport),
    ).toEqual({
      scale: 2,
      pan: { x: limit.x, y: 0 },
    });
  });
});

describe("clampZoom", () => {
  it("pulls a leftover pan back when the scale no longer overflows", () => {
    expect(
      clampZoomPan(
        { scale: asFitRelativeScale(4), pan: asPan(200, 80) },
        asFitRelativeScale(1),
        fitted,
        viewport,
      ),
    ).toEqual({ scale: 1, pan: { x: 0, y: 0 } });
  });
});

describe("centerTransform", () => {
  it("leaves the resting picture to the stylesheet", () => {
    expect(
      getCenterFrameTransform(
        { scale: asFitRelativeScale(1), pan: asPan(0, 0) },
        false,
      ),
    ).toBeNull();
  });

  it("centers first, then scales, with the pan in screen pixels", () => {
    expect(
      getCenterFrameTransform(
        { scale: asFitRelativeScale(2), pan: asPan(10, -4) },
        false,
      ),
    ).toBe("translate(calc(-50% + 10px), calc(-50% - 4px)) scale(2)");
  });

  it("returns a transform to animate back to zero pan and scale 1", () => {
    expect(
      getCenterFrameTransform(
        { scale: asFitRelativeScale(1), pan: asPan(0, 0) },
        true,
      ),
    ).toBe("translate(calc(-50% + 0px), calc(-50% + 0px)) scale(1)");
  });
});
