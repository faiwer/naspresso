import { createRoot } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { nullthrows } from "../../core/helpers/nullthrows";
import type { PreviewSession } from "./context";
import { PreviewModal } from "./PreviewModal";

import frameStyles from "./PreviewFrame.module.css";
import styles from "./PreviewModal.module.css";

vi.mock("./useResizeImage", () => ({ useResizeImage: () => null }));
vi.mock("@ant-design/icons", () => ({
  ArrowLeftOutlined: () => null,
  ArrowRightOutlined: () => null,
}));

describe("PreviewModal", () => {
  it("moves only the track on a one-finger swipe and waits for its own transform", async () => {
    const modal = await mount();
    await modal.centerFrame.down(1, 200);
    await modal.centerFrame.move(1, 100);
    expect(modal.track.style.transform).toBe("translateX(-100px)");
    expect(modal.center().style.transform).toBe("");

    // Lifting the finger commits the swipe: 100px exceeds the 40px threshold
    // (10% of the 400px snap distance), so the track animates to -400px.
    await modal.centerFrame.up(1, 100);
    expect(modal.track.style.transform).toBe("translateX(-400px)");

    // Neither a bubbling child transition nor another property ends the swipe.
    await modal.dispatchTransitionEnd(modal.center());
    await modal.dispatchTransitionEnd(modal.track, "opacity");
    expect(modal.picture()).toBe("b.jpg");
    expect(modal.track.style.transition).not.toBe("");

    // Only when the track finishes moving does c.jpg become the current picture.
    await modal.dispatchTransitionEnd(modal.track);
    expect(modal.picture()).toBe("c.jpg");
    expect(modal.track.style.transform).toBe("translateX(0px)");
  });

  it("lets a pinch take over a pending swipe and pans only the zoomed frame", async () => {
    const modal = await mount();
    await modal.centerFrame.down(1, 155);
    await modal.centerFrame.move(1, 150);

    // At 5px we're below the 8px drag threshold, so the pinch cancels the swipe.
    await modal.centerFrame.down(2, 250);
    await modal.centerFrame.move(1, 100);
    await modal.centerFrame.move(2, 300);

    // Doubling the gap from 100px to 200px leaves the picture at 2x on release.
    await modal.centerFrame.up(2, 300);
    await modal.centerFrame.up(1, 100);
    expect(modal.center().style.transform).toContain("scale(2)");
    expect(modal.track.style.transition).toBe("");

    // Both pinch fingers are up. A new drag should pan the picture, not swipe.
    await modal.centerFrame.down(3, 200);
    await modal.centerFrame.move(3, 260);
    expect(modal.center().style.transform).toContain("+ 60px");
    expect(modal.track.style.transform).toBe("translateX(0px)");

    // The 60px pan exceeds the 40px swipe threshold, but can't commit a swipe.
    await modal.centerFrame.up(3, 260);
    expect(modal.track.style.transition).toBe("");
    expect(modal.picture()).toBe("b.jpg");
  });

  it("ignores both arrow keys while zoomed and restores navigation at 1x", async () => {
    const modal = await mount();

    // Spread the fingers from 100px to 200px apart to zoom b.jpg to 2x.
    await modal.centerFrame.down(1, 150);
    await modal.centerFrame.down(2, 250);
    await modal.centerFrame.move(1, 100);
    await modal.centerFrame.move(2, 300);
    await modal.centerFrame.up(2, 300);
    await modal.centerFrame.up(1, 100);
    expect(modal.center().style.transform).toContain("scale(2)");

    const press = (key: string) =>
      act(() => {
        modal
          .center()
          .dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      });

    // Both neighbors exist, but neither key should start a swipe at 2x.
    for (const key of ["ArrowLeft", "ArrowRight"]) {
      await press(key);
      expect(modal.track.style.transform).toBe("translateX(0px)");
      expect(modal.track.style.transition).toBe("");
      expect(modal.picture()).toBe("b.jpg");
      expect(modal.center().style.transform).toContain("scale(2)");
    }

    // Halve the finger distance to return to 1x without a spring.
    await modal.centerFrame.down(1, 100);
    await modal.centerFrame.down(2, 300);
    await modal.centerFrame.move(1, 150);
    await modal.centerFrame.move(2, 250);
    await modal.centerFrame.up(2, 250);
    await modal.centerFrame.up(1, 150);
    expect(modal.center().style.transform).toBe("");

    // ArrowRight can now move the track one full frame left to show c.jpg.
    await press("ArrowRight");
    expect(modal.track.style.transform).toBe("translateX(-400px)");

    await modal.dispatchTransitionEnd(modal.track);
    expect(modal.picture()).toBe("c.jpg");
    expect(modal.center().style.transform).toBe("");

    // The new picture is at 1x, so a fresh drag should swipe back.
    await modal.centerFrame.down(3, 100);
    await modal.centerFrame.move(3, 200);
    expect(modal.track.style.transform).toBe("translateX(100px)");
  });

  it("accepts a new swipe after the browser cancels the previous one", async () => {
    const modal = await mount(false);
    await modal.centerFrame.down(1, 200);
    await modal.centerFrame.move(1, 100);

    // With no CSS transition, cancellation should leave the track at rest
    // immediately, regardless of which picture is now current.
    await modal.centerFrame.cancel(1, 100);
    expect(modal.track.style.transform).toBe("translateX(0px)");

    // Start a separate swipe in the opposite direction after cancellation.
    await modal.centerFrame.down(2, 100);
    await modal.centerFrame.move(2, 200);
    expect(modal.track.style.transform).toBe("translateX(100px)");
  });

  it("keeps swiping if a second finger lands after the threshold", async () => {
    const modal = await mount();
    await modal.centerFrame.down(1, 200);
    await modal.centerFrame.move(1, 180);

    // Moving 20px clears the 8px drag threshold, so finger 2 cannot start
    // a pinch, but the swipe hasn't yet covered the 40px needed without speed.
    await modal.centerFrame.down(2, 250);
    await modal.centerFrame.move(2, 350);
    await modal.centerFrame.up(2, 350);

    // Continue the original swipe from x=200.
    await modal.centerFrame.move(1, 100);
    expect(modal.center().style.transform).toBe("");
    expect(modal.track.style.transform).toBe("translateX(-100px)");

    // Finger 1's 100px drag clears the 40px threshold and commits the swipe.
    await modal.centerFrame.up(1, 100);
    await modal.dispatchTransitionEnd(modal.track);
    expect(modal.picture()).toBe("c.jpg");
  });

  it("does not turn a MOUSE drag into a swipe or a second pinch finger", async () => {
    const modal = await mount();

    // A 100px touch drag would commit a swipe, but MOUSE drags never start one.
    await modal.centerFrame.down(1, 200, "mouse");
    await modal.centerFrame.move(1, 100, "mouse");
    expect(modal.track.style.transform).toBe("translateX(0px)");
    await modal.centerFrame.up(1, 100, "mouse");
    expect(modal.track.style.transition).toBe("");

    // Start a touch gesture, then drag the mouse while the finger stays down.
    await modal.centerFrame.down(2, 150); // e.g. touchscreen
    await modal.centerFrame.down(1, 250, "mouse");
    await modal.centerFrame.move(1, 350, "mouse");
    await modal.centerFrame.up(1, 350, "mouse");
    expect(modal.center().style.transform).toBe("");

    // Only the finger's 50px movement should move the track.
    await modal.centerFrame.move(2, 100);
    expect(modal.track.style.transform).toBe("translateX(-50px)");
  });

  it("blocks swipes until the center frame finishes springing back to scale 1", async () => {
    const modal = await mount();
    await modal.centerFrame.shrink();
    const center = modal.center();

    // Scale 1 is the spring's destination, not proof the animation has ended.
    expect(center.style.transform).toContain("scale(1)");
    await modal.dispatchTransitionEnd(center, "opacity");
    expect(center.style.transition).not.toBe("");

    // Even a 100px drag can't commit a swipe while the zoom spring is running.
    await modal.centerFrame.down(3, 200);
    await modal.centerFrame.move(3, 100);
    await modal.centerFrame.up(3, 100);
    expect(modal.track.style.transform).toBe("translateX(0px)");
    expect(modal.track.style.transition).toBe("");

    await modal.dispatchTransitionEnd(center);
    expect(center.style.transform).toBe("");

    // Repeat the same drag as a new swipe after the spring finishes.
    await modal.centerFrame.down(4, 200);
    await modal.centerFrame.move(4, 100);
    expect(modal.track.style.transform).toBe("translateX(-100px)");
  });

  it("unlocks touch after a zoom release with no CSS transition", async () => {
    const modal = await mount(false /* animate: false */);
    await modal.centerFrame.shrink();

    // With no transition, the spring settles immediately and CSS centers the frame.
    expect(modal.center().style.transform).toBe("");

    // Start a new swipe without ever receiving transitionend for the zoom.
    await modal.centerFrame.down(3, 200);
    await modal.centerFrame.move(3, 100);
    expect(modal.track.style.transform).toBe("translateX(-100px)");
  });

  it("commits once and accepts another swipe if the track has no CSS transition", async () => {
    const modal = await mount(false);
    await modal.centerFrame.down(1, 200);
    await modal.centerFrame.move(1, 100);

    // The 100px drag clears the 40px threshold, so release commits the swipe
    // and selects c.jpg immediately when the browser skips the transition.
    await modal.centerFrame.up(1, 100);
    expect(modal.picture()).toBe("c.jpg");
    expect(modal.track.style.transition).toBe("");

    // A 100px drag to the right commits the return swipe to b.jpg.
    await modal.centerFrame.down(2, 100);
    await modal.centerFrame.move(2, 200);
    await modal.centerFrame.up(2, 200);
    expect(modal.picture()).toBe("b.jpg");
  });
});

const mount = async (animate = true) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  const restore = installBrowserStubs(animate);

  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
    restore();
  });

  const session: PreviewSession = {
    initialPos: 1,
    segments: [],
    files: ["a.jpg", "b.jpg", "c.jpg"].map((name) => ({
      kind: "file",
      name,
      originalName: null,
      size: 1000,
      mime: "image/jpeg",
      createdAt: null,
      modifiedAt: 0,
      hasPreview: true,
      image: { width: 800, height: 800, hdr: "none", animated: false },
    })),
  };

  await act(() =>
    root.render(<PreviewModal session={session} onClose={vi.fn()} />),
  );

  const dialog = nullthrows(host.querySelector("dialog"));

  const track = nullthrows(
    dialog.querySelector<HTMLElement>(`.${styles.track}`),
  );

  const center = () =>
    nullthrows(track.querySelector<HTMLElement>(`.${frameStyles.center}`));

  const pointer =
    (type: string) =>
    (pointerId: number, clientX: number, pointerType = "touch") =>
      act(() => {
        center().dispatchEvent(
          new PointerEvent(type, {
            pointerId,
            clientX,
            clientY: 200,
            pointerType,
            bubbles: true,
          }),
        );
      });
  const down = pointer("pointerdown");
  const move = pointer("pointermove");
  const up = pointer("pointerup");

  return {
    track,
    center,
    picture: () => dialog.getAttribute("aria-label"),
    dispatchTransitionEnd: (element: HTMLElement, propertyName = "transform") =>
      act(() => {
        element.dispatchEvent(
          new TransitionEvent("transitionend", { bubbles: true, propertyName }),
        );
      }),
    centerFrame: {
      down,
      move,
      up,
      cancel: pointer("pointercancel"),
      // simulates a two-finger pinch that zooms the picture below the minimum
      // allowed scale of 1
      shrink: async () => {
        await down(1, 100);
        await down(2, 300);
        await move(1, 150);
        await move(2, 250);
        expect(center().style.transform).toContain("scale(0.");
        await up(2, 250);
        await up(1, 150);
      },
    },
  };
};

const installBrowserStubs = (animate: boolean) => {
  class TransformTransition {
    transitionProperty = "transform";
    playState = "running";
  }
  vi.stubGlobal("CSSTransition", TransformTransition);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );

  const captured = new Set<number>();
  const methods = {
    setPointerCapture: (id: number) => void captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => void captured.delete(id),
    getAnimations(this: HTMLElement) {
      return animate && this.style.transition.includes("transform")
        ? [new TransformTransition()]
        : [];
    },
    showModal(this: HTMLDialogElement) {
      this.open = true;
      Object.defineProperties(nullthrows(this.firstElementChild), {
        clientWidth: { value: 400 },
        clientHeight: { value: 400 },
      });
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  };

  const prototype = HTMLElement.prototype;
  const original = Object.getOwnPropertyDescriptors(prototype);
  Object.assign(prototype, methods);

  return () => {
    for (const key of Object.keys(methods)) {
      if (original[key]) {
        Object.defineProperty(prototype, key, original[key]);
      } else {
        Reflect.deleteProperty(prototype, key);
      }
    }
    vi.unstubAllGlobals();
  };
};
