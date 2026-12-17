import { createRoot, useLayoutEffect, useState } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { nullthrows } from "../../../core/helpers/nullthrows";
import { fittedSize } from "../fittedSize";
import { rubberBand } from "../rubberBand";
import { usePreviewPan } from "./usePreviewPan";

vi.mock("../swipe/gesture", () => ({ DRAG_THRESHOLD_PX: 8 }));

describe("usePreviewPan", () => {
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
    expect(frame.pan().releasing).toBe(false);
    expect(frame.isZoomedRef.current).toBe(true);
  });

  it("keeps the same scale when resuming a pinch above maxScale", async () => {
    const frame = await mount();

    // Spreading from 60px to 300px gives a raw scale of 5, one above maxScale.
    await frame.down(1, 170);
    await frame.down(2, 230);
    await frame.move(1, 50);
    await frame.move(2, 350);
    const scale = 4 + rubberBand(1, 1);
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

    // The picture center was 85px left of the midpoint. At the displayed
    // scale it's now 85 * 4.4 / 4.25 = 88px away, a 3px shift left.
    frame.expectTransform(4.4, -3);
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

    // The spring targets the edge, not the center.
    await frame.up(1, 340);
    frame.expectTransform(2, 200);
    expect(frame.pan().releasing).toBe(true);

    // Swipe stays blocked because the picture is still zoomed in.
    await frame.settle();
    expect(frame.pan().releasing).toBe(false);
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
    frame.expectTransform(1, 0);
    expect(frame.pan().releasing).toBe(true);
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

  it("drops the previous picture's spring without waiting for transitionend", async () => {
    const frame = await mount();
    await frame.panPastEdge();

    // Switch pictures while the old picture is still springing back.
    await frame.navigate(1);
    expect(frame.pan().releasing).toBe(false);
    expect(frame.isZoomedRef.current).toBe(false);
    expect(frame.pan().transform).toBeNull();

    // A new pinch can start immediately on the new picture.
    await frame.zoomIn();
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
    expect(frame.pan().releasing).toBe(false);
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

  it("updates the spring destination on resize and accepts a pan after settling", async () => {
    const frame = await mount();
    await frame.panPastEdge();
    frame.expectTransform(2, 200);

    // Widening the viewport moves the spring's target from 200px to 100px.
    await frame.resize(600, 400);
    frame.expectTransform(2, 100);
    expect(frame.pan().releasing).toBe(true);

    await frame.settle();

    // Once the spring finishes, start a new pan 50px left from the new 100px offset.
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
    expect(frame.pan().releasing).toBe(true);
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

const mount = async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });

  const cancelPendingSwipe = vi.fn(() => true);
  const isZoomedRef = { current: false };
  const natural = { width: 800, height: 800 };
  let current: ReturnType<typeof usePreviewPan>;

  const initial = { pos: 0, width: 400, height: 400 };
  let update: (changes: Partial<typeof initial>) => void;

  const Probe = () => {
    const [{ pos, width, height }, setProps] = useState(initial);
    const viewport = { width, height, element: host };
    const pan = usePreviewPan({
      pos,
      fitted: fittedSize(natural, viewport),
      natural,
      viewport,
      swipeReleasing: false,
      cancelPendingSwipe,
      isZoomedRef,
    });

    useLayoutEffect(() => {
      current = pan;
      update = (changes) => setProps((prev) => ({ ...prev, ...changes }));
    }, [pan]);

    return (
      <div
        onPointerDown={pan.onPointerDown}
        onPointerMove={pan.onPointerMove}
        onPointerUp={pan.onPointerUp}
        onPointerCancel={pan.onPointerCancel}
      />
    );
  };

  await act(() => root.render(<Probe />));

  const frame = nullthrows(host.querySelector("div"));

  const captured = new Set<number>();
  frame.setPointerCapture = (id) => void captured.add(id);
  frame.hasPointerCapture = (id) => captured.has(id);
  frame.releasePointerCapture = (id) => void captured.delete(id);

  const touch = (type: string) => (pointerId: number, clientX: number) =>
    act(() => {
      frame.dispatchEvent(
        new PointerEvent(type, {
          pointerType: "touch",
          pointerId,
          clientX,
          clientY: 200,
          bubbles: true,
        }),
      );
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

  const expectTransform = (scale: number, x: number) => {
    const offset = x < 0 ? `- ${-x}px` : `+ ${x}px`;
    expect(current.transform).toBe(
      `translate(calc(-50% ${offset}), calc(-50% + 0px)) scale(${scale})`,
    );
  };

  return {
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
      expect(current.releasing).toBe(true);
    },
    pinchToDouble,
    zoomIn,
    expectTransform,
    cancelPendingSwipe,
    isZoomedRef,
    pan: () => current,
    settle: () => act(current.onSettled),
  };
};
