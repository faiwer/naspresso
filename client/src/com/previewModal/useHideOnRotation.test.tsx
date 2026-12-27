import { createRoot, useRef } from "react";
import { act } from "react/testing";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { nullthrows } from "../../core/helpers/nullthrows";
import { useHideOnRotation } from "./useHideOnRotation";

import styles from "./PreviewFrame.module.css";

describe("useHideOnRotation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setWindowSize(448, 843);
    return () => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    };
  });

  it("hides the photo but not the HDR pixel, then shows it again", async () => {
    const modal = await mount();

    // The browser bars take a different share of each orientation, so the
    // sides are not simply swapped.
    resize(899, 364);
    expect(modal.photo().style.visibility).toBe("hidden");
    expect(modal.pixel()?.style.visibility).toBe("");

    // A late resize of the same rotation must not postpone the return.
    vi.advanceTimersByTime(600);
    resize(899, 400);
    vi.advanceTimersByTime(100);
    expect(modal.photo().style.visibility).toBe("");
  });

  it("waits for the last rotation when the phone is turned back", async () => {
    const modal = await mount();
    resize(899, 364);
    vi.advanceTimersByTime(600);
    resize(448, 843);

    // The first rotation's deadline passes during the second animation.
    vi.advanceTimersByTime(600);
    expect(modal.photo().style.visibility).toBe("hidden");

    vi.advanceTimersByTime(100);
    expect(modal.photo().style.visibility).toBe("");
  });

  it("ignores resizes that keep the orientation", async () => {
    const modal = await mount();
    resize(448, 780);
    expect(modal.photo().style.visibility).toBe("");
  });

  it("ignores rotations without HDR photos", async () => {
    const modal = await mount({ hdr: false });
    resize(899, 364);
    expect(modal.photo().style.visibility).toBe("");
  });
});

const setWindowSize = (width: number, height: number) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
};

const resize = (width: number, height: number) => {
  setWindowSize(width, height);
  window.dispatchEvent(new Event("resize"));
};

const mount = async ({ hdr = true } = {}) => {
  const host = document.createElement("div");
  document.body.append(host);

  const root = createRoot(host);
  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });

  const Probe = () => {
    const ref = useRef<HTMLDivElement>(null);
    useHideOnRotation(ref);

    return (
      <div ref={ref}>
        {hdr && <img className={styles.hdrPixel} alt="" />}
        <img className={styles.image} alt="photo" />
      </div>
    );
  };

  await act(() => root.render(<Probe />));

  return {
    photo: () =>
      nullthrows(host.querySelector<HTMLImageElement>(`.${styles.image}`)),
    pixel: () => host.querySelector<HTMLImageElement>(`.${styles.hdrPixel}`),
  };
};
