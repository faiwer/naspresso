import { createRoot, useLayoutEffect, useState } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished } from "vitest";

import type { StorageFile } from "../../../api/storage.io";
import { nullthrows } from "../../../core/helpers/nullthrows";
import { asCssPixelSize } from "../pixels";
import { rubberBand } from "../rubberBand";
import { asDevicePixelRatio } from "../scales";
import { usePreviewSwipe } from "./usePreviewSwipe";

describe("usePreviewSwipe", () => {
  it("moves to the next picture on a short flick even if the release position repeats", async () => {
    const strip = await mount();

    // The drag is 10px short of the 40px distance threshold.
    await strip.down(200, 0);
    await strip.move(170, 16);
    expect(strip.swipe().translateX).toBe(-30);
    expect(strip.swipe().promoted).toBe("right");

    // At 30px in 18ms the projected travel clears 40px, so release commits
    // the swipe and targets one full frame to the left (-400px).
    await strip.up(170, 18);
    expect(strip.swipe().translateX).toBe(-400);
    expect(strip.pos()).toBe(1);

    // Only after the animation ends does the next picture take the center slot.
    await strip.settle();
    expect(strip.pos()).toBe(2);
    expect(strip.swipe().translateX).toBe(0);
    expect(strip.swipe().promoted).toBeNull();
  });

  it("returns to the current picture after a short flick followed by a pause", async () => {
    const strip = await mount();
    await strip.down(200, 0);
    await strip.move(170, 16);

    // Holding still for 200ms leaves no movement in the last 80ms, so the
    // 30px drag falls short of 40px and the track rolls back to zero.
    await strip.up(170, 216);
    expect(strip.swipe().translateX).toBe(0);

    await strip.settle();
    expect(strip.pos()).toBe(1);
  });

  it("recognizes a flick toward the previous picture after a slow start", async () => {
    const strip = await mount();
    await strip.down(200, 0);
    await strip.move(210, 500);
    expect(strip.swipe().promoted).toBe("left");

    // Averaging over the whole drag would score only 39px, short of 40px.
    await strip.move(230, 516);

    // The final 20px in 18ms provide enough speed to commit the swipe
    // toward the previous picture, one full frame to the right (+400px).
    await strip.up(230, 518);
    expect(strip.swipe().translateX).toBe(400);

    await strip.settle();
    expect(strip.pos()).toBe(0);
  });

  it("lets a pinch cancel a pending swipe only before the drag threshold", async () => {
    const strip = await mount();

    // At 7px the track hasn't moved yet, so a pinch can take over.
    await strip.down(200, 0);
    await strip.move(193, 16);
    expect(strip.swipe().translateX).toBe(0);
    expect(strip.swipe().cancelPending()).toBe(true);

    // The original finger keeps moving during the pinch.
    await strip.move(100, 32);
    await strip.up(100, 48);
    expect(strip.swipe().settling).toBe(false);
    expect(strip.swipe().translateX).toBe(0);

    // At 8px the new swipe owns the gesture, but navigation isn't decided yet.
    await strip.down(200, 100);
    await strip.move(192, 116);
    expect(strip.swipe().cancelPending()).toBe(false);
    expect(strip.swipe().translateX).toBe(-8);
  });

  it("resists dragging past the first picture and springs back on release", async () => {
    const strip = await mount(0);
    await strip.down(100, 0);
    await strip.move(200, 16);
    expect(strip.swipe().translateX).toBe(rubberBand(100, 400));
    expect(strip.swipe().promoted).toBeNull();

    // The 100px drag clears the 40px threshold, but there's no previous
    // picture to navigate to, so the track springs back to zero.
    await strip.up(200, 18);
    expect(strip.swipe().translateX).toBe(0);
    await strip.settle();
    expect(strip.pos()).toBe(0);
  });

  it("ignores new touches while zoomed or settling", async () => {
    const strip = await mount();
    strip.isZoomedRef.current = true;

    // While zoomed, a 100px drag belongs to pan and cannot commit a swipe.
    await strip.down(200, 0);
    await strip.move(300, 16);
    await strip.up(300, 32);
    expect(strip.swipe().settling).toBe(false);
    expect(strip.swipe().translateX).toBe(0);

    // Back at 1x, 50px clears the 40px threshold even after a 200ms pause,
    // so the swipe commits and targets one full frame to the left (-400px).
    strip.isZoomedRef.current = false;
    await strip.down(200, 100);
    await strip.move(150, 500);
    await strip.up(150, 700);
    expect(strip.swipe().translateX).toBe(-400);

    // A drag in the opposite direction cannot interrupt the animation.
    await strip.down(200, 720);
    await strip.move(300, 736);
    await strip.up(300, 752);
    expect(strip.swipe().translateX).toBe(-400);

    // The original swipe still lands on the next picture.
    await strip.settle();
    expect(strip.pos()).toBe(2);
  });
});

const mount = async (initialPos = 1) => {
  const host = document.createElement("div");
  document.body.append(host);

  const root = createRoot(host);
  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });

  const viewport = {
    ...asCssPixelSize({ width: 400, height: 400 }),
    pixelRatio: asDevicePixelRatio(1),
  };
  const files: StorageFile[] = ["a.jpg", "b.jpg", "c.jpg"].map((name) => ({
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
      width: 800,
      height: 800,
      hdr: "none",
      animated: false,
      geo: "none",
      takenAt: null,
    },
  }));
  const isZoomedRef = { current: false };
  let current: ReturnType<typeof usePreviewSwipe>;
  let position = initialPos;

  const Probe = () => {
    const [pos, setPos] = useState(initialPos);
    const swipe = usePreviewSwipe(
      files,
      pos,
      setPos,
      viewport,
      isZoomedRef,
      null,
    );
    useLayoutEffect(() => {
      current = swipe;
      position = pos;
    }, [swipe, pos]);

    return (
      <div
        onPointerDown={swipe.onPointerDown}
        onPointerMove={swipe.onPointerMove}
        onPointerUp={swipe.onPointerUp}
      />
    );
  };

  await act(() => root.render(<Probe />));
  const strip = nullthrows(host.querySelector("div"));

  const touch = (type: string) => (clientX: number, timeStamp: number) =>
    act(() => {
      const event = new PointerEvent(type, {
        pointerType: "touch",
        pointerId: 1,
        clientX,
        bubbles: true,
      });
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
      strip.dispatchEvent(event);
    });

  return {
    down: touch("pointerdown"),
    move: touch("pointermove"),
    up: touch("pointerup"),
    isZoomedRef,
    swipe: () => current,
    pos: () => position,
    settle: async () => {
      expect(current.settling).toBe(true);
      await act(current.onSettled);
      expect(current.settling).toBe(false);
    },
  };
};
