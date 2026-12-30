import { createRoot, useLayoutEffect, useState } from "react";
import { act } from "react/testing";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";

import type { StorageFile } from "../../../api/storage.io";
import { nullthrows } from "../../../core/helpers/nullthrows";
import { fittedSize } from "../fittedSize";
import { asCssPixelSize, asImagePixelSize } from "../pixels";
import { rubberBand } from "../rubberBand";
import { asDevicePixelRatio } from "../scales";
import { SETTLE_MS } from "../swipe/gesture";
import { usePreviewSwipe } from "../swipe/usePreviewSwipe";
import { usePreviewPan } from "./usePreviewPan";

// The spring and inertia advance only when a test asks for the next frame.
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"],
  });
});
afterEach(() => void vi.useRealTimers());

describe("usePreviewPan", () => {
  it("springs back to two physical pixels per image pixel on a 2× screen", async () => {
    const frame = await mount(2);
    await frame.down(1, 150);
    await frame.down(2, 250);
    await frame.move(1, 50);
    await frame.move(2, 350);
    frame.expectTransform(2 + rubberBand(1, 0.5), 0);

    await frame.up(2, 350);
    await frame.up(1, 50);

    // The spring starts from the resisted scale the fingers left.
    frame.expectTransform(2 + rubberBand(1, 0.5), 0);
    await frame.settle();
    frame.expectTransform(2, 0);
  });

  it("applies the threshold only until the first drag, even when returning to the start", async () => {
    const frame = await mount();
    await frame.zoomIn();

    await frame.down(1, 200);
    await frame.move(1, 207);
    frame.expectTransform(2, 0 /* no pan */);

    // Reached the threshold, so pan is applied.
    await frame.move(1, 208);
    frame.expectTransform(2, 8);

    // Back under the threshold. The pan is still applied, because the pan is
    // already active.
    await frame.move(1, 203);
    frame.expectTransform(2, 3);
    await frame.move(1, 200);
    frame.expectTransform(2, 0);

    await frame.up(1, 200);

    // A new gesture still respects the threshold.
    await frame.down(1, 200);
    await frame.move(1, 203);
    // Still under the threshold, so no pan.
    frame.expectTransform(2, 0);
  });

  it("follows the remaining finger immediately after a pinch", async () => {
    const frame = await mount();
    await frame.pinchToDouble();

    // The remaining finger can pan by 3px without reaching the 8px threshold.
    await frame.up(2, 300);
    await frame.move(1, 103);
    frame.expectTransform(2, 3);

    // The pan is within limits, so the picture stays zoomed without a spring.
    await frame.up(1, 103);
    await frame.settle();
    frame.expectTransform(2, 3);
    expect(frame.isZoomedRef.current).toBe(true);
  });

  it("keeps the same scale when resuming a pinch above maxScale", async () => {
    const frame = await mount();

    // Spreading from 60px to 300px gives a raw scale of 5, one above maxScale.
    await frame.down(1, 170);
    await frame.down(2, 230);
    await frame.move(1, 50);
    await frame.move(2, 350);
    const scale = 4 + rubberBand(1, 0.25 * 4);
    frame.expectTransform(scale, 0);

    // Pan with the remaining finger without releasing the zoom.
    await frame.up(2, 350);
    await frame.move(1, 60);
    frame.expectTransform(scale, 10);

    // Move both fingers 10px to the right, keeping them 200px apart.
    await frame.down(3, 260);
    await frame.move(1, 70);
    await frame.move(3, 270);
    frame.expectTransform(scale, 20);
  });

  it("keeps the midpoint anchored when zooming further above maxScale", async () => {
    const frame = await mount();

    // Reach raw scale 5, then lift one finger without releasing the zoom.
    await frame.down(1, 170);
    await frame.down(2, 230);
    await frame.move(1, 50);
    await frame.move(2, 350);
    await frame.up(1, 50);
    frame.expectTransform(4.25, 0);

    // Spread from 130px to 156px around x=285, taking raw scale from 5 to 6.
    await frame.down(3, 220);
    await frame.move(2, 363);
    await frame.move(3, 207);

    // The picture center was 85px left of the midpoint. The displayed scale
    // grows from 4.25 to 4.4, so it lands 88px away, a 3px shift left.
    frame.expectTransform(4 + rubberBand(2, 1), -3);
  });

  it("keeps the midpoint anchored when zooming in from a pan past the edge", async () => {
    const frame = await mount();
    await frame.zoomIn();

    // Of the 280px drag, the first 200px are within bounds and 80px show as 25px.
    await frame.down(1, 70);
    await frame.move(1, 350);
    frame.expectTransform(2, 225);

    // Spread from 100px to 150px around x=300, taking scale from 2 to 3.
    await frame.down(2, 250);
    await frame.move(1, 375);
    await frame.move(2, 225);

    // The visible picture center was at x=425, 125px right of the midpoint.
    // It should land at x=300 + 125 * 3 / 2 = 487.5, within the new pan limit.
    frame.expectTransform(3, 287.5);
  });

  it("resists only the excess pan and returns to the edge on release", async () => {
    const frame = await mount();
    await frame.zoomIn();

    // At 2x the pan limit is 200px, so only the last 60px are rubberized.
    await frame.down(1, 100);
    await frame.move(1, 360);
    frame.expectTransform(2, 200 + rubberBand(60, 400));

    // Moving back 20px leaves 40px of raw pan beyond the edge.
    await frame.move(1, 340);
    frame.expectTransform(2, 200 + rubberBand(40, 400));

    // The spring starts where the finger left the picture.
    await frame.up(1, 340);
    frame.expectTransform(2, 200 + rubberBand(40, 400));

    // It lands on the edge, not the center. Swipe stays blocked because the
    // picture is still zoomed in.
    await frame.settle();
    frame.expectTransform(2, 200);
    expect(frame.isZoomedRef.current).toBe(true);
  });

  it("blocks swipe below scale 1 until the picture springs back to rest", async () => {
    const frame = await mount();

    // Halve the distance between the fingers without moving their midpoint.
    await frame.down(1, 100);
    await frame.down(2, 300);
    await frame.move(1, 150);
    await frame.move(2, 250);
    frame.expectTransform(1 - rubberBand(0.5, 1), 0);
    expect(frame.isZoomedRef.current).toBe(true);

    // Below scale 1, lifting just one finger starts the spring back to rest.
    await frame.up(2, 250);
    frame.expectTransform(1 - rubberBand(0.5, 1), 0);
    expect(frame.isZoomedRef.current).toBe(true);

    // Swipe becomes available only once the spring finishes.
    await frame.up(1, 150);
    await frame.settle();
    expect(frame.pan().transform).toBeNull();
    expect(frame.isZoomedRef.current).toBe(false);
  });

  it("does not start a pinch once swipe owns the gesture", async () => {
    const frame = await mount();

    // The first finger crosses the swipe threshold before the second lands.
    await frame.down(1, 150);
    await frame.move(1, 130);
    expect(frame.cancelPendingSwipe).not.toHaveBeenCalled();

    // The second finger tries to start a pinch, but the swipe can't be cancelled.
    frame.cancelPendingSwipe.mockReturnValue(false);
    await frame.down(2, 250);
    expect(frame.cancelPendingSwipe).toHaveBeenCalledOnce();

    // Spreading the fingers leaves the picture at its fitted size.
    await frame.move(1, 100);
    await frame.move(2, 300);
    expect(frame.pan().transform).toBeNull();
    expect(frame.isZoomedRef.current).toBe(false);
  });
});

describe("interrupting the spring", () => {
  const advance = () => act(() => void vi.advanceTimersToNextFrame());
  /** Raw value after `frames` 16ms frames of the spring. */
  const springAt = (from: number, to: number, frames: number) =>
    from + (to - from) * (1 - (1 - (frames * 16) / SETTLE_MS) ** 2);

  it("pans from where the finger caught the picture", async () => {
    const frame = await mount();
    await frame.panPastEdge();
    await advance();
    const caught = springAt(260, 200, 1);
    frame.expectTransform(2, 200 + rubberBand(caught - 200, 400));

    // The touch freezes the picture in place, still past the edge.
    await frame.down(3, 200);
    await advance();
    frame.expectTransform(2, 200 + rubberBand(caught - 200, 400));

    // The drag continues from the caught position without a jump.
    await frame.move(3, 100);
    frame.expectTransform(2, caught - 100);
  });

  // It checks that tapping the picture mid-spring doesn't leave it stuck past
  // the edge. The touch stops the spring, so something has to start it again
  // when the finger lifts.
  it("springs back again after a tap that caught it", async () => {
    const frame = await mount();
    await frame.panPastEdge();
    await advance();
    const caught = springAt(260, 200, 1);

    // The held finger keeps the picture past the edge for longer than the
    // spring would have needed to finish.
    await frame.down(3, 200);
    await frame.settle();
    frame.expectTransform(2, 200 + rubberBand(caught - 200, 400));

    // The tap never moved, but the picture must not stay past the edge.
    await frame.up(3, 200);
    await frame.settle();
    frame.expectTransform(2, 200);
  });

  it("keeps springing under one finger below 1× and lets the second one pinch", async () => {
    const frame = await mount();
    await frame.down(1, 100);
    await frame.down(2, 300);
    await frame.move(1, 150);
    await frame.move(2, 250);
    await frame.up(2, 250);
    await frame.up(1, 150);
    await advance();

    // One finger can't pan below 1×, so it neither stops the spring nor swipes.
    await frame.down(3, 100);
    await advance();
    const caught = springAt(0.5, 1, 2);
    frame.expectTransform(1 - rubberBand(1 - caught, 1), 0);
    expect(frame.isZoomedRef.current).toBe(true);

    // The second finger freezes the picture, and spreading doubles its scale.
    await frame.down(4, 300);
    await advance();
    frame.expectTransform(1 - rubberBand(1 - caught, 1), 0);
    await frame.move(3, 0);
    await frame.move(4, 400);
    frame.expectTransform(caught * 2, 0);

    // The result is within bounds, so nothing pulls it back on release.
    await frame.up(4, 400);
    await frame.up(3, 0);
    await frame.settle();
    frame.expectTransform(caught * 2, 0);
  });
});

describe("changing pictures", () => {
  it("resets zoom and pan even when returning to the original picture", async () => {
    const frame = await mount();
    await frame.zoomIn();

    // Start a one-finger pan so both zoom and pan need resetting.
    await frame.down(1, 200);
    await frame.move(1, 250);
    await frame.up(1, 250);
    frame.expectTransform(2, 50);

    await frame.navigate(1);
    expect(frame.pan().transform).toBeNull();
    expect(frame.isZoomedRef.current).toBe(false);

    await frame.navigate(0);
    expect(frame.pan().transform).toBeNull();
  });

  it("drops the previous picture's spring", async () => {
    const frame = await mount();
    await frame.panPastEdge();

    // Switch pictures while the old picture is still springing back.
    await frame.navigate(1);
    expect(frame.isZoomedRef.current).toBe(false);
    expect(frame.pan().transform).toBeNull();

    // A new pinch can start immediately on the new picture.
    await frame.zoomIn();
    frame.expectTransform(2, 0);

    // The old spring must not move the new picture.
    await frame.settle();
    frame.expectTransform(2, 0);
  });

  it("ignores fingers left over from a pinch on the previous picture", async () => {
    const frame = await mount();
    await frame.pinchToDouble();

    // Switch pictures with both fingers still down, then lift only finger 2.
    await frame.navigate(1);
    await frame.move(1, 50);
    await frame.up(2, 300);
    expect(frame.pan().transform).toBeNull();

    // A single new finger must not form a pinch with the remaining old one.
    await frame.down(3, 200);
    await frame.move(3, 300);
    expect(frame.pan().transform).toBeNull();
    expect(frame.isZoomedRef.current).toBe(false);
  });
});

describe("resizing while zoomed", () => {
  it("recomputes native zoom and clamps pan when the fitted size changes", async () => {
    const frame = await mount();

    // 1:1 on the 400px viewport is 2× the fitted picture. Panning 180px right
    // reaches the 200px limit.
    await act(frame.pan().presets.onActual);
    await frame.down(1, 150);
    await frame.move(1, 330);
    await frame.up(1, 330);
    frame.expectTransform(2, 180);

    // A 600px-wide viewport fits the picture at 500px, so 1:1 drops to 1.6×
    // and the pan limit shrinks to 100px.
    await frame.resize(600, 500);
    frame.expectTransform(1.6, 100);
    expect(frame.pan().presets.actualActive).toBe(true);

    // At 800px the picture fits natively, so Fit and 1:1 are the same scale.
    await frame.resize(800, 800);
    expect(frame.pan().transform).toBeNull();
    expect(frame.pan().presets.fitActive).toBe(true);
    expect(frame.pan().presets.actualActive).toBe(true);
  });

  it("preserves legal pan and clamps it when the viewport gets wider", async () => {
    const frame = await mount();
    await frame.zoomIn();

    // Finish a separate 150px pan before changing the viewport.
    await frame.down(1, 100);
    await frame.move(1, 250);
    await frame.up(1, 250);

    // The picture stays 800px wide. The pan limit shrinks to 150px, then 50px.
    await frame.resize(500, 400);
    frame.expectTransform(2, 150);
    await frame.resize(700, 400);
    frame.expectTransform(2, 50);
  });

  it("reduces both scale and pan when a larger fitted picture lowers maxScale", async () => {
    const frame = await mount();
    await frame.down(1, 150);
    await frame.down(2, 250);
    await frame.move(1, 0);
    await frame.move(2, 400);
    await frame.up(1, 0);
    await frame.up(2, 400);

    // With both pinch fingers lifted, start a new pan at 4x.
    await frame.down(3, 50);
    await frame.move(3, 350);
    await frame.up(3, 350);
    frame.expectTransform(4, 300);

    // At 2x the 800px picture fills the 1600px viewport horizontally.
    await frame.resize(1600, 800);
    frame.expectTransform(2, 0);
  });

  it("lands on the new edge when resized mid-spring and accepts a pan", async () => {
    const frame = await mount();
    await frame.panPastEdge();

    // Widening the viewport moves the edge from 200px to 100px, and the
    // stopped spring must not pull the picture back to the old one.
    await frame.resize(600, 400);
    frame.expectTransform(2, 100);
    await frame.settle();
    frame.expectTransform(2, 100);

    // Start a new pan 50px left from the new 100px offset.
    await frame.down(3, 200);
    await frame.move(3, 150);
    frame.expectTransform(2, 50);
  });
});

describe("pointer ownership", () => {
  it("releases capture and springs to the edge when a pan is cancelled", async () => {
    const frame = await mount();
    await frame.zoomIn();
    await frame.down(1, 100);
    await frame.move(1, 360);
    expect(frame.captured.has(1)).toBe(true);

    await frame.cancel(1, 360);
    expect(frame.captured.has(1)).toBe(false);
    await frame.settle();
    frame.expectTransform(2, 200);
  });

  it("allows a fresh gesture when both pinch pointers are cancelled", async () => {
    const frame = await mount();
    await frame.pinchToDouble();
    await frame.cancel(2, 300);
    await frame.cancel(1, 100);
    expect(frame.captured.size).toBe(0);

    // The next finger starts a new pan at the zoom left by the cancelled pinch.
    await frame.down(3, 200);
    await frame.move(3, 250);
    frame.expectTransform(2, 50);
  });

  it("ignores a third finger without interrupting the original pinch", async () => {
    const frame = await mount();
    await frame.pinchToDouble();
    await frame.down(3, 200);
    await frame.move(3, 350);
    await frame.up(3, 350);
    frame.expectTransform(2, 0);
    expect(frame.captured).toEqual(new Set([1, 2]));

    // The original two fingers keep spreading without starting a new pinch.
    await frame.move(1, 50);
    await frame.move(2, 350);
    frame.expectTransform(3, 0);
  });

  it("ignores movement and release from an unrelated pointer during a pan", async () => {
    const frame = await mount();
    await frame.zoomIn();
    await frame.down(1, 100);
    await frame.move(1, 150);

    // Finger 2 never joined this pan, so lifting it must not end finger 1's drag.
    await frame.move(2, 350);
    await frame.up(2, 350);
    frame.expectTransform(2, 50);

    await frame.move(1, 200);
    frame.expectTransform(2, 100);
  });
});

describe("desktop gestures", () => {
  it("consumes horizontal scroll and clamps wheel zoom around the cursor", async () => {
    const frame = await mount();

    // Horizontal scroll is consumed without moving or scaling the picture.
    await frame.wheel({ deltaX: 100 });
    expect(frame.pan().transform).toBeNull();

    // At 4×, keeping the point 50px right of center under the cursor
    // requires moving the picture 4 × 50 − 50 = 150px to the left.
    await frame.wheel({ deltaY: -2000, clientX: 250 });

    // Scrolling further at the limit must not re-anchor to the new cursor.
    await frame.wheel({ deltaY: -100 });
    frame.expectTransform(4, -150);

    // Scrolling past 1× leaves the picture centered and swipe available.
    await frame.wheel({ deltaY: 2000 });
    await frame.wheel({ deltaY: 100 });
    expect(frame.pan().transform).toBeNull();
    await frame.down(1, 200);
    await frame.move(1, 100);
    await frame.up(1, 100);
    await frame.settleSwipe();
    expect(frame.pos()).toBe(1);
  });

  it.each([
    [0, -400],
    [1, -25],
    [2, -1],
  ])("normalizes wheel mode %i", async (deltaMode, deltaY) => {
    const frame = await mount();

    // 400px, 25 lines of 16px and one viewport all give four 1.2× steps.
    await frame.wheel({ deltaMode, deltaY });
    frame.expectTransform(Math.exp(4 * Math.log(1.2)), 0);
  });

  it("uses cumulative Safari scale and ignores duplicate wheels until gestureend", async () => {
    const frame = await mount();

    // Both scales are relative to the start, so the result is 2×, not 3×.
    await frame.gesture("gesturestart", 1);
    await frame.gesture("gesturechange", 1.5);
    await frame.gesture("gesturechange", 2);

    // A wheel event for the same pinch must not apply the zoom twice.
    await frame.wheel({ ctrlKey: true, deltaY: -100 });
    frame.expectTransform(2, 0);

    // After gestureend the same wheel delta takes us to the 4× cap.
    await frame.gesture("gestureend", 2);
    await frame.wheel({ ctrlKey: true, deltaY: -100 });
    frame.expectTransform(4, 0);
  });

  it("reverses immediately and tracks the latest cursor through 1× while pressed", async () => {
    const frame = await mount();

    // At 1× the cursor moves but the picture stays put.
    await frame.mouse("pointerdown", 100);
    await frame.mouse("pointermove", 200);
    expect(frame.pan().transform).toBeNull();

    // Zoom without releasing the button, then drag 100px past the edge.
    await frame.wheel({ deltaY: -2000 });
    expect(frame.pan().cursor).toBe("grabbing");
    await frame.mouse("pointermove", 900);
    frame.expectTransform(4, 600);

    // The first 5px back count immediately despite the 100px overshoot.
    await frame.mouse("pointermove", 895);
    frame.expectTransform(4, 595);

    // Moving back to the center at 1× resets the drag origin to x=200.
    await frame.wheel({ deltaY: 2000 });
    await frame.mouse("pointermove", 200);

    // Only the 10px traveled after zooming back in should count.
    await frame.wheel({ deltaY: -2000 });
    await frame.mouse("pointermove", 210);

    await frame.mouse("pointerup", 210);
    frame.expectTransform(4, 10);
    expect(frame.pan().cursor).toBe("grab");
    expect(frame.captured.size).toBe(0);
  });

  it.each(["lostpointercapture", "pointercancel", "navigate"])(
    "ends mouse capture on %s",
    async (reason) => {
      const frame = await mount();
      await frame.mouse("pointerdown", 100);
      expect(frame.captured.has(9)).toBe(true);

      // The drag ends without a pointerup.
      if (reason === "navigate") {
        await frame.navigate(1);
      } else {
        await frame.mouse(reason, 100);
      }
      expect(frame.captured.size).toBe(0);

      // Once zoomed, a stale drag would move the picture 50px to the right.
      await frame.wheel({ deltaY: -2000 });
      await frame.mouse("pointermove", 150);
      frame.expectTransform(4, 0);
    },
  );

  it("keeps touches and desktop drags exclusive and respects swipe ownership", async () => {
    const frame = await mount();

    // The first finger blocks desktop input even before it starts a swipe.
    await frame.down(1, 150);
    await frame.wheel({ deltaY: -100 });
    await frame.mouse("pointerdown", 100);
    expect(frame.captured).toEqual(new Set([1]));
    await frame.up(1, 150);

    // A swipe past its threshold refuses to yield to wheel zoom.
    frame.cancelPendingSwipe.mockReturnValueOnce(false);
    await frame.wheel({ deltaY: -100 });
    expect(frame.pan().transform).toBeNull();

    // With the mouse down first, the new finger cannot claim capture.
    await frame.mouse("pointerdown", 100);
    await frame.down(2, 200);
    expect(frame.captured).toEqual(new Set([9]));
  });
});

describe("keyboard pan", () => {
  const tick = () => act(() => void vi.advanceTimersByTime(16));
  const setup = async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    onTestFinished(() => void vi.useRealTimers());
    const frame = await mount();
    await frame.zoomIn();
    return frame;
  };

  it("steps on keydown, repeats until keyup and ignores auto-repeat", async () => {
    const frame = await setup();

    // ArrowLeft looks left, so the picture moves right.
    const down = await frame.key("keydown", "ArrowLeft");
    expect(down.defaultPrevented).toBe(true);
    frame.expectTransform(2, 15);

    await frame.key("keydown", "ArrowLeft", { repeat: true });
    frame.expectTransform(2, 15);
    await tick();
    await tick();
    frame.expectTransform(2, 45);

    await frame.key("keyup", "ArrowLeft");
    await tick();
    frame.expectTransform(2, 45);
  });

  it("pans diagonally with two keys and clamps at the edge", async () => {
    const frame = await setup();
    await frame.key("keydown", "ArrowUp");
    await frame.key("keydown", "ArrowRight");
    frame.expectTransform(2, -15, 15);

    await tick();
    frame.expectTransform(2, -30, 30);

    // The 200px pan limit at 2× is reached and held.
    for (let i = 0; i < 20; i++) {
      await tick();
    }
    frame.expectTransform(2, -200, 200);
  });

  it("ignores keys at 1× and with modifiers, and stops on another key", async () => {
    const frame = await mount(); // NO zoom!
    const atRest = await frame.key("keydown", "ArrowUp");
    expect(atRest.defaultPrevented).toBe(false);
    expect(frame.pan().transform).toBeNull();

    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    onTestFinished(() => void vi.useRealTimers());

    await frame.zoomIn();
    await frame.key("keydown", "ArrowLeft", { shiftKey: true });
    frame.expectTransform(2, 0);

    // Cmd swallows the arrow's keyup on macOS, so it must end the pan itself.
    await frame.key("keydown", "ArrowLeft");
    await frame.key("keydown", "Meta", { metaKey: true });
    await tick();
    frame.expectTransform(2, 15);
  });

  it("stops repeating after navigation", async () => {
    const frame = await setup();
    await frame.key("keydown", "ArrowLeft");
    await frame.navigate(1);
    await frame.zoomIn();
    await tick();
    frame.expectTransform(2, 0);
  });
});

describe("inertial pan", () => {
  const advance = () => act(() => void vi.advanceTimersToNextFrame());
  const setup = async () => {
    const frame = await mount();
    await frame.zoomIn();
    await frame.down(1, 100, 0);
    await frame.move(1, 120, 18);
    return frame;
  };

  it.each(["wheel", "drag"])("stops on desktop %s", async (input) => {
    const frame = await setup();

    // Let the picture coast for one frame before desktop input takes over.
    await frame.up(1, 120, 20);
    await advance();

    if (input === "wheel") {
      await frame.wheel({ deltaY: -100 });
    } else {
      await frame.mouse("pointerdown", 100);
    }

    // The next inertia tick must not overwrite the desktop transform.
    const stopped = frame.pan().transform;
    await advance();
    expect(frame.pan().transform).toBe(stopped);
  });

  it("stops on first contact and stays stopped after a tap", async () => {
    const frame = await setup();
    await frame.up(1, 120, 20);
    await advance();
    frame.expectTransform(2, 20 + 250 * (1 - Math.exp(-16 / 250)));
    const stopped = frame.pan().transform;
    await frame.down(1, 150);
    await advance();
    await frame.up(1, 150);
    await advance();
    expect(frame.pan().transform).toBe(stopped);
  });

  it("stops on a repeated 1:1 preset and does not undo the recenter", async () => {
    const frame = await setup();
    await frame.up(1, 120, 20);
    await advance();
    expect(frame.pan().presets.actualActive).toBe(true);

    await act(frame.pan().presets.onActual);
    frame.expectTransform(2, 0);
    await advance();
    frame.expectTransform(2, 0);
  });

  it("re-grabs the moving image and lets a second finger start a pinch", async () => {
    const frame = await setup();
    await frame.up(1, 120, 20);
    await advance();
    await frame.down(1, 140);
    await frame.move(1, 150);
    await advance();
    frame.expectTransform(2, 20 + 250 * (1 - Math.exp(-16 / 250)) + 10);
    await frame.down(2, 250);
    await frame.move(2, 300);
    expect(frame.pan().transform).toContain("scale(3)");
  });

  it("uses only fresh movement after a pinch handoff", async () => {
    const frame = await setup();
    await frame.down(2, 220, 30);
    await frame.up(2, 220, 500);
    await frame.move(1, 110, 510);
    await frame.up(1, 110, 520);
    await advance();
    frame.expectTransform(2, 10 - 125 * (1 - Math.exp(-16 / 250)));
  });

  it("follows a late reversal instead of the total displacement", async () => {
    const frame = await setup();
    await frame.move(1, 180, 200);
    // reverses direction, moving left by 20 px
    await frame.move(1, 160, 218);
    await frame.up(1, 160, 220);
    await advance();
    // The overall displacement is +60 px (right), but the release velocity is −1 px/ms (left).
    frame.expectTransform(2, 60 - 250 * (1 - Math.exp(-16 / 250)));
  });

  it.each(["cancel", "pause", "reduce", "pinch"])(
    "skips momentum on %s",
    async (reason) => {
      const frame = await setup();

      if (reason === "reduce") {
        vi.stubGlobal("matchMedia", () => ({ matches: true }));
        onTestFinished(() => void vi.unstubAllGlobals());
      }
      if (reason === "pinch") {
        await frame.down(2, 220, 19);
        await frame.up(2, 220, 20);
      }

      if (reason === "cancel") {
        await frame.cancel(1, 120, 20);
      } else {
        await frame.up(
          1,
          reason === "pinch" ? 122 : 120,
          reason === "pause" ? 200 : 22,
        );
      }

      await advance();
      frame.expectTransform(2, 20);
    },
  );

  it.each(["resize", "navigate"])(
    "cancels the next frame on %s",
    async (change) => {
      const frame = await setup();
      await frame.up(1, 120, 20);
      await advance();
      if (change === "resize") {
        await frame.resize(420, 400);
      } else {
        await frame.navigate(1);
      }
      const stopped = frame.pan().transform;
      await advance();
      expect(frame.pan().transform).toBe(stopped);
    },
  );
});

const mount = async (pixelRatio = 1) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });

  const isZoomedRef = { current: false };
  const natural = asImagePixelSize({ width: 800, height: 800 });
  const files: StorageFile[] = ["a.jpg", "b.jpg"].map((name) => ({
    kind: "file",
    name,
    originalName: null,
    location: "/",
    size: 1000,
    mime: "image/jpeg",
    createdAt: null,
    modifiedAt: 0,
    hasPreview: true,
    image: {
      ...natural,
      hdr: "none",
      animated: false,
      geo: "none",
      takenAt: null,
    },
  }));
  const cancelPendingSwipe = vi.fn(() => currentSwipe.cancelPending());
  let current: ReturnType<typeof usePreviewPan>;
  let currentSwipe: ReturnType<typeof usePreviewSwipe>;
  let position = 0;

  const initial = { pos: 0, width: 400, height: 400 };
  let update: (changes: Partial<typeof initial>) => void;

  const Probe = () => {
    const [{ pos, width, height }, setProps] = useState(initial);
    const viewport = {
      ...asCssPixelSize({ width, height }),
      pixelRatio: asDevicePixelRatio(pixelRatio),
      element: host,
    };
    const { size, actualScale } = fittedSize(natural, viewport);
    const swipe = usePreviewSwipe(
      files,
      pos,
      (pos) => setProps((prev) => ({ ...prev, pos })),
      viewport,
      isZoomedRef,
      null,
    );
    const pan = usePreviewPan({
      trace: null,
      pos,
      fitted: size,
      actualScale,
      viewport,
      swipeReleasing: swipe.settling,
      cancelPendingSwipe,
      isZoomedRef,
    });

    useLayoutEffect(() => {
      current = pan;
      currentSwipe = swipe;
      position = pos;
      update = (changes) => setProps((prev) => ({ ...prev, ...changes }));
    }, [pan, swipe, pos]);

    return (
      <div
        onPointerDown={swipe.onPointerDown}
        onPointerMove={swipe.onPointerMove}
        onPointerUp={swipe.onPointerUp}
        onPointerCancel={swipe.onPointerCancel}
      >
        <div
          onPointerDown={pan.onPointerDown}
          onPointerMove={pan.onPointerMove}
          onPointerUp={pan.onPointerUp}
          onPointerCancel={pan.onPointerCancel}
        />
      </div>
    );
  };

  await act(() => root.render(<Probe />));

  const frame = nullthrows(host.querySelector(":scope > div > div"));

  const captured = new Set<number>();
  frame.setPointerCapture = (id) => void captured.add(id);
  frame.hasPointerCapture = (id) => captured.has(id);
  frame.releasePointerCapture = (id) => void captured.delete(id);

  const touch =
    (type: string) =>
    (pointerId: number, clientX: number, timeStamp = 0) =>
      act(() => {
        const event = new PointerEvent(type, {
          pointerType: "touch",
          pointerId,
          clientX,
          clientY: 200,
          bubbles: true,
        });
        Object.defineProperty(event, "timeStamp", { value: timeStamp });
        frame.dispatchEvent(event);
      });
  const down = touch("pointerdown");
  const move = touch("pointermove");
  const up = touch("pointerup");

  const pinchToDouble = async () => {
    await down(1, 150);
    await down(2, 250);
    await move(1, 100);
    await move(2, 300);
  };

  const zoomIn = async () => {
    await pinchToDouble();
    await up(2, 300);
    await up(1, 100);
  };

  const expectTransform = (scale: number, x: number, y = 0) => {
    const offset = (value: number) =>
      value < 0 ? `- ${-value}px` : `+ ${value}px`;
    expect(current.transform).toBe(
      `translate(calc(-50% ${offset(x)}), calc(-50% ${offset(y)})) scale(${scale})`,
    );
  };

  return {
    key: async (type: string, key: string, init?: KeyboardEventInit) => {
      const event = new KeyboardEvent(type, {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      await act(() => void document.dispatchEvent(event));
      return event;
    },
    mouse: (type: string, clientX: number) =>
      act(() => {
        frame.dispatchEvent(
          new PointerEvent(type, {
            pointerType: "mouse",
            pointerId: 9,
            buttons: 1,
            clientX,
            clientY: 200,
            bubbles: true,
          }),
        );
      }),
    wheel: (init: WheelEventInit) =>
      act(() => {
        const event = new WheelEvent("wheel", {
          clientX: 200,
          clientY: 200,
          bubbles: true,
          cancelable: true,
          ...init,
        });
        frame.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
      }),
    gesture: (type: string, scale: number) =>
      act(() => {
        const event = new MouseEvent(type, {
          clientX: 200,
          clientY: 200,
          bubbles: true,
          cancelable: true,
        });
        frame.dispatchEvent(Object.assign(event, { scale }));
        expect(event.defaultPrevented).toBe(true);
      }),
    down,
    move,
    up,
    cancel: touch("pointercancel"),
    captured,
    navigate: (pos: number) => act(() => update({ pos })),
    resize: (width: number, height: number) =>
      act(() => update({ width, height })),
    panPastEdge: async () => {
      await zoomIn();
      await down(1, 100);
      await move(1, 360);
      await up(1, 360);
      // The picture is still past its 200px limit, so the spring is pending.
      expectTransform(2, 200 + rubberBand(60, 400));
    },
    pinchToDouble,
    zoomIn,
    expectTransform,
    cancelPendingSwipe,
    isZoomedRef,
    pan: () => current,
    pos: () => position,
    /** Runs the spring to its end, plus one frame for rounding. */
    settle: () => act(() => void vi.advanceTimersByTime(SETTLE_MS + 16)),
    settleSwipe: async () => {
      expect(currentSwipe.settling).toBe(true);
      await act(currentSwipe.onSettled);
    },
  };
};
