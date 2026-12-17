import { createRoot, useLayoutEffect } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { nullthrows } from "../../../core/helpers/nullthrows";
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
  const fitted = { width: 400, height: 400 };
  let current: ReturnType<typeof usePreviewPan>;

  const Probe = () => {
    const pan = usePreviewPan({
      pos: 0,
      fitted,
      natural: { width: 800, height: 800 },
      viewport: { ...fitted, element: host },
      swipeReleasing: false,
      cancelPendingSwipe,
      isZoomedRef,
    });

    useLayoutEffect(() => {
      current = pan;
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

  const expectTransform = (scale: number, x: number) =>
    expect(current.transform).toBe(
      `translate(calc(-50% + ${x}px), calc(-50% + 0px)) scale(${scale})`,
    );

  return {
    down,
    move,
    up,
    pinchToDouble,
    zoomIn,
    expectTransform,
    cancelPendingSwipe,
    isZoomedRef,
    pan: () => current,
    settle: () => act(current.onSettled),
  };
};
