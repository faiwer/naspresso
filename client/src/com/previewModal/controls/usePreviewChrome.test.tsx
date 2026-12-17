import { createRoot } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { nullthrows } from "../../../core/helpers/nullthrows";
import { usePreviewChrome } from "./usePreviewChrome";

describe("usePreviewChrome", () => {
  it("hides controls 1500ms after the last mouse movement", async () => {
    const chrome = await mount();
    expect(chrome.visible()).toBe(false);
    await chrome.moveMouse();
    expect(chrome.visible()).toBe(true);

    await advance(1000);
    await chrome.moveMouse();
    await advance(1499);
    expect(chrome.visible()).toBe(true);
    await advance(1);
    expect(chrome.visible()).toBe(false);
  });

  it("keeps controls visible while hovered and restarts the timer on exit", async () => {
    const chrome = await mount();
    await chrome.moveMouse();
    await chrome.enter();
    await advance(3000);
    expect(chrome.visible()).toBe(true);

    await chrome.leave();
    await advance(1499);
    expect(chrome.visible()).toBe(true);
    await advance(1);
    expect(chrome.visible()).toBe(false);
  });

  it.each(["pointerup", "pointercancel"])(
    "ignores imitation mouse events during touch and for 700ms after %s",
    async (end) => {
      const chrome = await mount();
      await chrome.touch("pointerdown");
      await chrome.touch("pointermove");
      await chrome.moveMouse();
      expect(chrome.visible()).toBe(false);

      await chrome.touch(end);
      await advance(699);
      await chrome.moveMouse();
      expect(chrome.visible()).toBe(false);

      await advance(1);
      await chrome.moveMouse();
      expect(chrome.visible()).toBe(true);
    },
  );

  it("ignores a mouse event marked by Chromium as coming from touch", async () => {
    const chrome = await mount();
    const event = new PointerEvent("pointermove", { pointerType: "mouse" });
    Object.defineProperty(event, "sourceCapabilities", {
      value: { firesTouchEvents: true },
    });
    await act(() => void chrome.viewport.dispatchEvent(event));
    expect(chrome.visible()).toBe(false);
    await chrome.moveMouse();
    expect(chrome.visible()).toBe(true);
  });
});

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

const mount = async () => {
  const host = document.createElement("div");
  const viewport = document.createElement("div");
  document.body.append(viewport, host);
  const root = createRoot(host);

  onTestFinished(async () => {
    vi.useRealTimers();
    await act(() => root.unmount());
    host.remove();
    viewport.remove();
  });

  const Probe = () => {
    const chrome = usePreviewChrome(viewport);
    return (
      <div
        hidden={!chrome.visible}
        onPointerOver={chrome.onPointerOver}
        onPointerOut={chrome.onPointerOut}
      />
    );
  };

  await act(() => root.render(<Probe />));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const controls = nullthrows(host.querySelector("div"));

  return {
    viewport,
    visible: () => !controls.hidden,
    moveMouse: () => dispatch(viewport, "pointermove", "mouse"),
    enter: () => dispatch(controls, "pointerover", "mouse"),
    leave: () => dispatch(controls, "pointerout", "mouse"),
    touch: (type: string) => dispatch(viewport, type, "touch"),
  };
};

const dispatch = (target: HTMLElement, type: string, pointerType: string) =>
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, { pointerType, bubbles: true }),
    );
  });
