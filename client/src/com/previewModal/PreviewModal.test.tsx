import type { DropdownProps } from "antd";
import {
  cloneElement,
  createPortal,
  createRoot,
  isValidElement,
  useState,
} from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import type { Geo, Hdr, StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import { AUTO_FULLSCREEN_KEY } from "./autoFullscreen";
import type { PreviewSession } from "./context";
import { PreviewModal } from "./PreviewModal";
import { SETTLE_MS } from "./swipe/gesture";
import { QUIET_MS } from "./usePreviewImages";

import controlsStyles from "./controls/PreviewControls.module.css";
import frameStyles from "./PreviewFrame.module.css";
import styles from "./PreviewModal.module.css";

vi.mock("@ant-design/icons", () => ({
  ArrowLeftOutlined: () => null,
  ArrowRightOutlined: () => null,
  CloseOutlined: () => null,
  CheckOutlined: () => <i className="anticon-check" />,
  DownloadOutlined: () => null,
  EllipsisOutlined: () => null,
  ExpandOutlined: () => null,
  FullscreenExitOutlined: () => null,
  FullscreenOutlined: () => null,
  InfoCircleOutlined: () => null,
  QuestionCircleOutlined: () => null,
  LoadingOutlined: () => null,
}));

vi.mock("antd", () => ({
  Tooltip: ({
    children,
    title,
    getPopupContainer,
  }: {
    children: React.ReactNode;
    title?: React.ReactNode;
    getPopupContainer?: (trigger: HTMLElement) => HTMLElement;
  }) => (
    <>
      {children}
      {title != null &&
        createPortal(
          <div role="tooltip">{title}</div>,
          nullthrows(getPopupContainer)(document.body),
        )}
    </>
  ),
  Dropdown: ({
    children,
    getPopupContainer,
    menu,
    open,
    onOpenChange,
  }: DropdownProps) => {
    if (!isValidElement(children)) {
      throw new Error("Expected one dropdown trigger");
    }
    return (
      <>
        {cloneElement(children, {
          onClick: () => onOpenChange?.(!open, { source: "trigger" }),
        })}
        {open &&
          createPortal(
            <div onClick={() => onOpenChange?.(false, { source: "menu" })}>
              {menu?.items?.map((item) =>
                item && "label" in item ? (
                  <div
                    key={item.key}
                    role="menuitem"
                    onClick={(domEvent) => {
                      if ("onClick" in item) {
                        const key = String(item.key);
                        item.onClick?.({
                          key,
                          keyPath: [key],
                          item: domEvent.currentTarget,
                          domEvent,
                        });
                      }
                    }}
                  >
                    {item.label}
                    {"extra" in item && item.extra}
                  </div>
                ) : null,
              )}
            </div>,
            nullthrows(getPopupContainer)(document.body),
          )}
      </>
    );
  },
}));

describe("PreviewModal", () => {
  it("starts upgrades during a pinch and promotes the decoded node without remounting", async () => {
    installFakeClock();
    const modal = await mount(true, true);
    const first = getImageBySize(modal.center(), 1024);
    await loadImage(first);

    // The fingers start 100px apart. Spreading them to 150px zooms to 1.5x,
    // and 400px * 2dppx * 1.5 asks for 1200px, one tier above the shown 1024.
    await modal.centerFrame.down(1, 150);
    await modal.centerFrame.down(2, 250);
    await modal.centerFrame.move(2, 300);
    const middle = getImageBySize(modal.center(), 1536);
    expect(middle.classList.contains(frameStyles.pendingImage)).toBe(true);
    expect(middle.getAttribute("aria-hidden")).toBe("true");

    // Hold its decode, so the next zoom can overtake it before it paints.
    let finishMiddle = () => {};
    middle.decode = () => new Promise((resolve) => (finishMiddle = resolve));
    await act(() => void middle.dispatchEvent(new Event("load")));

    // 250px apart is 2.5x, which asks for 2000px and jumps to the 2048 tier.
    // The 1536 never decoded, so its request is dropped instead of shown.
    await modal.centerFrame.move(2, 400);
    const largest = getImageBySize(modal.center(), 2048);
    expect(middle.hasAttribute("src")).toBe(false); // It'll cancel the HTTP request.
    await act(() => finishMiddle());
    await act(() => void middle.dispatchEvent(new Event("error")));
    expect(first.getAttribute("aria-hidden")).toBe("false");
    expect(largest.getAttribute("aria-hidden")).toBe("true");

    // Pinching back to 1x keeps the same 2048 node. Zooming out neither
    // remounts it nor goes back to a smaller tier.
    await modal.centerFrame.move(2, 250);
    expect(getImageBySize(modal.center(), 2048)).toBe(largest);
    await loadImage(largest);
    await waitForQuiet();
    expect(modal.center().querySelectorAll("img")).toHaveLength(1);
    expect(modal.center().querySelector("img")).toBe(largest);
    expect(largest.getAttribute("aria-hidden")).toBe("false");
    expect(largest.classList.contains(frameStyles.pendingImage)).toBe(false);
  });

  it("holds a decoded upgrade until the preview stops moving", async () => {
    installFakeClock();
    const modal = await mount(true, true);
    const first = getImageBySize(modal.center(), 1024);
    await loadImage(first);

    // The upgrade decodes in the middle of a pinch, so it must stay hidden.
    await modal.centerFrame.down(1, 150);
    await modal.centerFrame.down(2, 250);
    await modal.centerFrame.move(2, 300);
    const upgrade = getImageBySize(modal.center(), 1536);
    await loadImage(upgrade);
    expect(upgrade.getAttribute("aria-hidden")).toBe("true");

    // Another move just before the wait ends must restart it in full.
    await wait(QUIET_MS - 1);
    await modal.centerFrame.move(2, 301);
    await wait(QUIET_MS - 1);
    expect(upgrade.getAttribute("aria-hidden")).toBe("true");
    expect(first.getAttribute("aria-hidden")).toBe("false");

    // Resting fingers let the upgrade in without lifting them.
    await wait(1);
    expect(upgrade.getAttribute("aria-hidden")).toBe("false");
    expect(first.isConnected).toBe(false);
  });

  it("reacts to DPR alone without retrying a failed tier or downgrading", async () => {
    const modal = await mount(true, true);
    const first = getImageBySize(modal.center(), 1024);
    await loadImage(first);

    // 4dppx on the 400px viewport asks for 1600px, so the 1536 tier starts.
    await modal.changeDpr(4);
    const failed = getImageBySize(modal.center(), 1536);
    await act(() => void failed.dispatchEvent(new Event("error")));

    // A small nudge stays on that tier and must not retry the failure.
    await modal.changeDpr(4.1);
    expect(getImageBySize(modal.center(), 1536)).toBe(failed);

    // Dropping to 2dppx keeps the 1024 on screen. Nothing smaller replaces it.
    await modal.changeDpr(2);
    expect(getImageBySize(modal.center(), 1536)).toBe(failed);
    expect(first.getAttribute("aria-hidden")).toBe("false");

    // 5dppx asks for 2000px, so the 2048 tier loads and takes over.
    await modal.changeDpr(5);
    const bigger = getImageBySize(modal.center(), 2048);
    await loadImage(bigger);

    // The loaded tier stays after the DPR drops. Nothing downgrades it.
    await modal.changeDpr(2);
    expect(modal.center().querySelector("img")).toBe(bigger);
  });

  it("marks the skeleton as failed only when nothing is shown", async () => {
    const modal = await mount(true, true);
    const skeleton = () =>
      modal.center().querySelector(`.${frameStyles.skeleton}`);
    const first = getImageBySize(modal.center(), 1024);
    expect(skeleton()?.classList.contains(frameStyles.failed)).toBe(false);

    await act(() => void first.dispatchEvent(new Event("error")));
    expect(skeleton()?.classList.contains(frameStyles.failed)).toBe(true);
    expect(skeleton()?.getAttribute("role")).toBe("img");
    expect(skeleton()?.getAttribute("aria-label")).toBe("Failed to load b.jpg");

    // A higher tier loads over the failure and replaces the skeleton.
    await modal.changeDpr(4);
    expect(skeleton()?.classList.contains(frameStyles.failed)).toBe(false);
    await loadImage(getImageBySize(modal.center(), 1536));
    expect(skeleton()).toBeNull();

    // A failed upgrade keeps the shown image and brings no skeleton back.
    await modal.changeDpr(5);
    const upgrade = getImageBySize(modal.center(), 2048);
    await act(() => void upgrade.dispatchEvent(new Event("error")));
    expect(skeleton()).toBeNull(); // A smaller image is shown
  });

  it("keeps an HDR pixel in the frames of HDR photos only", async () => {
    const modal = await mount(true, true);
    const pixel = () =>
      modal.center().querySelector(`.${frameStyles.hdrPixel}`);
    const setHdr = (hdr: Hdr) =>
      modal.updateSession(({ files }) => ({
        files: files.map((file) => ({
          ...file,
          image: { ...nullthrows(file.image), hdr },
        })),
      }));

    // Photos without confirmed HDR data must not switch the display to HDR.
    for (const hdr of ["none", "fake", "unknown"] as const) {
      await setHdr(hdr);
      expect(pixel()).toBeNull();
    }

    // Every real HDR kind has the pixel while its photo is still loading.
    for (const hdr of ["pq", "hlg", "gain_map"] as const) {
      await setHdr(hdr);
      expect(pixel()).not.toBeNull();
    }

    // The same pixel outlives the skeleton, so HDR holds until the photo paints.
    const loading = pixel();
    await loadImage(getImageBySize(modal.center(), 1024));
    expect(modal.center().querySelector(`.${frameStyles.skeleton}`)).toBeNull();
    expect(pixel()).toBe(loading);
  });

  it("keeps loaded neighbors mounted and remembers only successful sources across remounts", async () => {
    const modal = await mount(true, true);
    const center = modal.center();
    const first = getImageBySize(center, 1024);
    const right = () =>
      nullthrows(modal.track.querySelector(`.${frameStyles.right}`));

    const left = nullthrows(modal.track.querySelector(`.${frameStyles.left}`));
    expect(left.querySelector("img")).toBeNull();
    // The right frame waits for the center, and the left waits for the right.
    expect(right().querySelector("img")).toBeNull();
    await loadImage(first);
    const neighbor = getImageBySize(right(), 1024);
    await loadImage(neighbor);
    expect(getImageBySize(left, 1024)).toBeTruthy();

    // 4dppx upgrades the center to 1536. 5dppx asks for 2048, which fails, and
    // dropping back to 2dppx does not downgrade what is already shown.
    await modal.changeDpr(4);
    await loadImage(getImageBySize(center, 1536));
    await modal.changeDpr(5);
    const failed = getImageBySize(center, 2048);
    await act(() => void failed.dispatchEvent(new Event("error")));
    await modal.changeDpr(2);

    // The loaded neighbor becomes the center without remounting.
    await modal.navigate("ArrowRight");
    expect(modal.center().querySelector("img")).toBe(neighbor);
    expect(center.querySelectorAll("img")).toHaveLength(2);

    // One more swipe unmounts the old center and aborts the failed request.
    await modal.navigate("ArrowRight");
    expect(center.isConnected).toBe(false);
    expect(failed.hasAttribute("src")).toBe(false);

    // Coming back remounts the frame. The 2048 never decoded, so the frame
    // starts from the remembered 1536, and the current 5dppx asks for it again.
    await modal.navigate("ArrowLeft");
    await modal.changeDpr(5);
    await modal.navigate("ArrowLeft");
    expect(modal.center()).not.toBe(center);
    expect(modal.center().querySelectorAll("img")).toHaveLength(1);
    const remembered = getImageBySize(modal.center(), 1536);
    expect(remembered.getAttribute("aria-hidden")).toBe("true");
    await loadImage(remembered);
    expect(remembered.getAttribute("aria-hidden")).toBe("false");
    expect(
      getImageBySize(modal.center(), 2048).getAttribute("aria-hidden"),
    ).toBe("true");
  });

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

  it("uses the same physical-pixel Fit for the frame and swipe distance after a DPR change", async () => {
    const modal = await mount();
    expect(modal.center().style.width).toBe("400px");
    expect(modal.center().querySelector("img")?.getAttribute("src")).toBe(
      "/api/storage/file/b.jpg",
    );

    await modal.changeDpr(4);
    expect(modal.center().style.width).toBe("200px");
    const neighbor = nullthrows(
      modal.track.querySelector<HTMLElement>(`.${frameStyles.right}`),
    );
    expect(neighbor.style.width).toBe("200px");

    await modal.centerFrame.down(1, 200);
    await modal.centerFrame.move(1, 100);
    await modal.centerFrame.up(1, 100);
    expect(modal.track.style.transform).toBe("translateX(-300px)");
    await modal.dispatchTransitionEnd(modal.track);
    expect(modal.center()).toBe(neighbor);
    expect(modal.center().style.width).toBe("200px");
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
    installFakeFrames();
    const modal = await mount();
    await modal.centerFrame.shrink();
    const center = modal.center();

    // Even a 100px drag can't commit a swipe while the zoom spring is running.
    await modal.centerFrame.down(3, 200);
    await modal.centerFrame.move(3, 100);
    await modal.centerFrame.up(3, 100);
    expect(modal.track.style.transform).toBe("translateX(0px)");
    expect(modal.track.style.transition).toBe("");

    await finishSpring();
    expect(center.style.transform).toBe("");

    // Repeat the same drag as a new swipe after the spring finishes.
    await modal.centerFrame.down(4, 200);
    await modal.centerFrame.move(4, 100);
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

describe("PreviewModal fullscreen", () => {
  it("toggles fullscreen from the button and the plain F key", async () => {
    const modal = await mount();
    const fullscreen = installFullscreen();
    const button = () =>
      nullthrows(
        modal.dialog.querySelector<HTMLButtonElement>(
          'button[aria-label="Full screen"], button[aria-label="Exit full screen"]',
        ),
      );
    const pressKey = (key: string, init: KeyboardEventInit = {}) =>
      act(
        () =>
          void modal.dialog.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
          ),
      );

    // The button requests fullscreen and reflects it once the browser enters.
    expect(button().getAttribute("aria-pressed")).toBe("false");
    await act(() => button().click());
    expect(fullscreen.request).toHaveBeenCalledOnce();
    expect(button().getAttribute("aria-pressed")).toBe("false");
    await fullscreen.enter();
    expect(button().getAttribute("aria-pressed")).toBe("true");

    // A modified chord is not the shortcut.
    await pressKey("F", { shiftKey: true });
    expect(fullscreen.exit).not.toHaveBeenCalled();

    // The plain F leaves fullscreen, and the button follows.
    await pressKey("f");
    expect(fullscreen.exit).toHaveBeenCalledOnce();
    await fullscreen.leave();
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });
});

describe("PreviewModal zoom presets", () => {
  it("shows, holds, and hides the presets with the rest of the chrome", async () => {
    const modal = await mount(true, true);
    const layer = nullthrows(
      modal.preset("Fit").closest(`.${controlsStyles.layer}`),
    );
    const visible = () => layer.classList.contains(controlsStyles.visible);
    const timer = vi.spyOn(window, "setTimeout");
    const cancelTimer = vi.spyOn(window, "clearTimeout");
    onTestFinished(() => {
      timer.mockRestore();
      cancelTimer.mockRestore();
    });

    // The chrome starts hidden and appears on the first mouse move.
    expect(visible()).toBe(false);
    await modal.centerFrame.move(1, 200, "mouse");
    expect(visible()).toBe(true);

    const hover = (type: "pointerover" | "pointerout") =>
      act(() => {
        modal
          .preset("Fit")
          .dispatchEvent(
            new PointerEvent(type, { pointerType: "mouse", bubbles: true }),
          );
      });
    const findIdleTimer = () => {
      const index = timer.mock.calls.findLastIndex(
        ([, delay]) => delay === 1500,
      );
      return nullthrows(timer.mock.results[index]).value;
    };
    // Hovering the presets cancels the pending idle timer, so they stay up.
    const beforeHover = findIdleTimer();
    await hover("pointerover");
    expect(visible()).toBe(true);
    expect(cancelTimer).toHaveBeenCalledWith(beforeHover);

    // Leaving them starts a fresh 1500ms timer, and it hides the chrome.
    await hover("pointerout");
    const afterHover = findIdleTimer();
    expect(afterHover).not.toBe(beforeHover);
    window.clearTimeout(afterHover);
    const [onIdle] = nullthrows(
      timer.mock.calls.findLast(([, delay]) => delay === 1500),
    );
    if (typeof onIdle !== "function") throw new Error("Missing chrome timer");
    await act(() => void onIdle());
    expect(visible()).toBe(false);
  });

  it("keeps using generated previews at 1:1 for unsupported images", async () => {
    const modal = await mount(true, true, {
      mime: "image/heic",
      unsupportedImageMimes: new Set(["image/heic"]),
    });

    await modal.clickPreset("1:1");
    expect(getImageBySize(modal.center(), 2880)).not.toBeNull();
    expect(modal.dialog.querySelector('img[src*="/file/"]')).toBeNull();
  });

  it("jumps to 1:1, requests the original, and recenters on repeat clicks", async () => {
    const modal = await mount(true, true);
    // At 2dppx only Fit is active, and 1:1 is a plain button.
    expect(modal.activePresets()).toEqual(["Fit"]);
    expect(modal.preset("1:1").hasAttribute("tabindex")).toBe(false);

    // 1:1 is 5× Fit for a 4000px picture, jumps without a transition, and
    // asks for the original file.
    await modal.clickPreset("1:1");
    const centered = modal.center().style.transform;
    expect(centered).toContain("scale(5)");
    expect(modal.center().style.transition).toBe("");
    expect(modal.center().querySelector('img[src*="/file/"]')).not.toBeNull();
    expect(modal.activePresets()).toEqual(["1:1"]);

    // Panning keeps the scale at 1:1 but moves the picture off center.
    await modal.centerFrame.down(1, 200);
    await modal.centerFrame.move(1, 250);
    await modal.centerFrame.up(1, 250);
    expect(modal.center().style.transform).not.toBe(centered);
    expect(modal.activePresets()).toEqual(["1:1"]);

    // Clicking 1:1 again recenters, and Fit clears the transform.
    await modal.clickPreset("1:1");
    expect(modal.center().style.transform).toBe(centered);
    await modal.clickPreset("Fit");
    expect(modal.center().style.transform).toBe("");
    expect(modal.activePresets()).toEqual(["Fit"]);
  });

  it("highlights neither preset at custom zoom and restores Fit after spring-back", async () => {
    installFakeFrames();
    const modal = await mount(true, true);
    // A pinch below 1× springs back, and the settled frame is Fit again.
    await modal.centerFrame.shrink();
    await finishSpring();
    expect(modal.activePresets()).toEqual(["Fit"]);

    // A pinch to 1.5× is neither Fit nor 1:1.
    await modal.centerFrame.down(1, 150);
    await modal.centerFrame.down(2, 250);
    await modal.centerFrame.move(2, 300);
    await modal.centerFrame.up(2, 300);
    await modal.centerFrame.up(1, 150);
    expect(modal.activePresets()).toEqual([]);
  });

  it("jumps out of a running spring without animating to the preset", async () => {
    installFakeFrames();
    const modal = await mount(true, true);
    // The spring back to Fit is still running.
    await modal.centerFrame.shrink();
    expect(modal.center().style.transform).toContain("scale(0.");

    // 1:1 replaces it immediately, and the old spring never moves it again.
    await modal.clickPreset("1:1");
    expect(modal.center().style.transform).toContain("scale(5)");
    await finishSpring();
    expect(modal.center().style.transform).toContain("scale(5)");
    expect(modal.activePresets()).toEqual(["1:1"]);
  });

  it("1x1: updates native zoom on DPR changes and resets to Fit on navigation", async () => {
    const modal = await mount(true, true);
    // 1:1 is 5× Fit at 2dppx. Doubling the DPR halves it to 2.5×.
    await modal.clickPreset("1:1");
    await modal.changeDpr(4);
    expect(modal.center().style.transform).toContain("scale(2.5)");
    expect(modal.activePresets()).toEqual(["1:1"]);

    // Navigating drops the zoom, so the next picture opens at Fit.
    const next = nullthrows(
      modal.dialog.querySelector<HTMLElement>(`.${controlsStyles.right}`),
    );
    await act(() => next.click());
    await modal.dispatchTransitionEnd(modal.track);
    expect(modal.picture()).toBe("c.jpg");
    expect(modal.center().style.transform).toBe("");
    expect(modal.activePresets()).toEqual(["Fit"]);
  });

  it("hides both at native Fit and shows Fit when DPR separates them", async () => {
    // An 800px picture on the 400px viewport at 2dppx fits at 1:1, so the
    // two presets coincide and neither is shown.
    const modal = await mount();
    expect(modal.activePresets()).toEqual([]);

    // At 1dppx the native size is 2× Fit, so Fit is shown on its own.
    await modal.changeDpr(1);
    expect(modal.center().style.transform).toBe("");
    expect(modal.activePresets()).toEqual(["Fit"]);
  });
});

describe("PreviewModal actions", () => {
  it("opens inside the dialog and downloads the current original, decoding sealed files", async () => {
    const modal = await mount(false, true);
    // The next image has a different on-disk name from its decrypted filename.
    await modal.updateSession(({ files }) => ({
      files: files.map((file) => ({
        ...file,
        location: "/album #1",
        originalName: file.name === "c.jpg" ? "sealed.npe" : null,
      })),
    }));

    const trigger = modal.actions();
    const download = () =>
      nullthrows(modal.dialog.querySelector<HTMLAnchorElement>("a[download]"));

    // The popup must stay inside the native dialog and keep the idle chrome visible.
    await act(() => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const layer = nullthrows(trigger.closest(`.${controlsStyles.layer}`));
    expect(layer.classList.contains(controlsStyles.visible)).toBe(true);
    expect(download().textContent).toBe("Download original file");
    expect(download().getAttribute("href")).toBe(
      "/api/storage/file/album%20%231/b.jpg",
    );
    expect(download().download).toBe("b.jpg");

    // After navigating, the link must target the new file and request decryption.
    await act(() => trigger.click());
    expect(layer.classList.contains(controlsStyles.visible)).toBe(false);
    await modal.navigate("ArrowRight");
    await act(() => trigger.click());
    expect(download().getAttribute("href")).toBe(
      "/api/storage/file/album%20%231/sealed.npe?decode=true",
    );
    expect(download().download).toBe("c.jpg");

    // Suppress the actual download so the click can exercise menu dismissal.
    const link = download();
    link.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
    await act(() => link.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps image information visible after chrome idles and updates it on navigation", async () => {
    const nextName = "A long filename for the next image.jpg";
    const modal = await mount(false, false, {
      names: ["a.jpg", "b.jpg", nextName],
    });
    await modal.updateSession(({ files }) => ({
      files: files.map((file) =>
        file.name === nextName
          ? {
              ...file,
              size: 2 * 1024 ** 2,
              image: {
                width: 1200,
                height: 900,
                hdr: "gain_map",
                animated: false,
                geo: "none",
                takenAt: null,
              },
            }
          : file,
      ),
    }));
    const trigger = modal.actions();
    const layer = nullthrows(trigger.closest(`.${controlsStyles.layer}`));
    const panel = () =>
      modal.dialog.querySelector('section[aria-label="Image information"]');
    const choose = async (label: string) => {
      await act(() => trigger.click());
      await act(() => modal.menuItem(label).click());
    };
    const pressKey = (key: string, init: KeyboardEventInit = {}) =>
      act(
        () =>
          void modal.dialog.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
          ),
      );

    // The panel starts hidden and opens without becoming part of the fading chrome.
    expect(panel()).toBeNull();
    const timer = vi.spyOn(window, "setTimeout");
    onTestFinished(() => void timer.mockRestore());
    await modal.centerFrame.move(1, 200, "mouse");
    await choose("Information panel");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(layer.classList.contains(controlsStyles.visible)).toBe(true);
    expect(layer.contains(panel())).toBe(false);
    expect(nullthrows(panel()).textContent).toContain("SDR");

    // The same panel is still present when the chrome's idle timer fires.
    const timerIndex = timer.mock.calls.findLastIndex(
      ([, delay]) => delay === 1500,
    );
    const [onIdle] = nullthrows(timer.mock.calls[timerIndex]);
    window.clearTimeout(nullthrows(timer.mock.results[timerIndex]).value);
    if (typeof onIdle !== "function") throw new Error("Missing chrome timer");
    await act(() => void onIdle());
    expect(layer.classList.contains(controlsStyles.visible)).toBe(false);
    expect(panel()).not.toBeNull();

    // Navigation updates the open panel using the next file's original metadata.
    await modal.navigate("ArrowRight");
    const details = nullthrows(panel());
    expect(
      Array.from(details.querySelectorAll("dd"), (row) => row.textContent),
    ).toEqual([
      "1200 × 900 px",
      "HDR · Gain map",
      nextName,
      "image/jpeg · jpg",
      "2 MiB",
    ]);
    expect(details.querySelector("[title]")?.getAttribute("title")).toBe(
      nextName,
    );

    // Either close affordance hides the panel without closing the preview.
    await choose("Hide information panel");
    expect(panel()).toBeNull();
    await choose("Information panel");
    const close = nullthrows(nullthrows(panel()).querySelector("button"));
    expect(close.getAttribute("aria-label")).toBe("Hide information panel");
    await act(() => close.click());
    expect(panel()).toBeNull();
    expect(modal.picture()).toBe(nextName);

    // The plain "I" toggles the panel. A modified chord, like shift-I, does not.
    await pressKey("i");
    expect(panel()).not.toBeNull();
    await pressKey("I", { shiftKey: true });
    expect(panel()).not.toBeNull();
    await pressKey("i");
    expect(panel()).toBeNull();
    await act(() => trigger.click());
    expect(
      modal.menuItem("Information panel").querySelector("kbd")?.textContent,
    ).toBe("I");
  });

  it("links to a map only for a photo with a known position", async () => {
    const positions: Record<string, Geo> = {
      "a.jpg": { lat: 18.47068, lng: -66.12185, country: "PR" },
      "sea.jpg": { lat: 30, lng: -40, country: null },
      "b.jpg": "none",
      "c.jpg": "unknown",
    };
    const modal = await mount(false, false, {
      names: Object.keys(positions),
      initialPos: 0,
    });
    await modal.updateSession(({ files }) => ({
      files: files.map((file) => ({
        ...file,
        image: {
          ...nullthrows(file.image),
          geo: nullthrows(positions[file.name]),
        },
      })),
    }));
    const panel = () =>
      nullthrows(
        modal.dialog.querySelector('section[aria-label="Image information"]'),
      );
    await act(() => modal.actions().click());
    await act(() => modal.menuItem("Information panel").click());

    const link = () => nullthrows(panel().querySelector("a"));

    // The country links to the position in a new tab, and the panel does not
    // print the coordinates.
    expect(link().textContent).toBe("🇵🇷 Puerto Rico");
    expect(link().href).toBe(
      "https://www.google.com/maps/search/?api=1&query=18.47068,-66.12185",
    );
    expect(link().target).toBe("_blank");
    expect(panel().textContent).not.toContain("18.47068");

    // Outside any country the map is still reachable.
    await modal.navigate("ArrowRight");
    expect(modal.picture()).toBe("sea.jpg");
    expect(link().textContent).toBe("Open in Google Maps");

    // Without a position there is nothing to link to, so the row is gone.
    for (const name of ["b.jpg", "c.jpg"]) {
      await modal.navigate("ArrowRight");
      expect(modal.picture()).toBe(name);
      expect(panel().querySelector("a")).toBeNull();
      expect(panel().textContent).not.toContain("Location");
    }
  });

  it("shows when a photo was taken only if the date is known", async () => {
    const modal = await mount(false, false, {
      names: ["dated.jpg", "undated.jpg"],
      initialPos: 0,
    });
    await modal.updateSession(({ files }) => ({
      files: files.map((file) => ({
        ...file,
        image: {
          ...nullthrows(file.image),
          takenAt: file.name === "dated.jpg" ? "2024-05-01T12:34:00" : null,
        },
      })),
    }));
    const panel = () =>
      nullthrows(
        modal.dialog.querySelector('section[aria-label="Image information"]'),
      );
    await act(() => modal.actions().click());
    await act(() => modal.menuItem("Information panel").click());

    // The camera's clock time is shown, not converted to the user's zone.
    expect(panel().textContent).toContain("Taken");
    expect(panel().textContent).toContain("12:34");

    // Without a date the row is gone.
    await modal.navigate("ArrowRight");
    expect(modal.picture()).toBe("undated.jpg");
    expect(panel().textContent).not.toContain("Taken");
  });

  it("explains a fake HDR image inside the dialog", async () => {
    const modal = await mount(false, false, {
      names: ["a.jpg"],
      initialPos: 0,
    });
    await modal.updateSession(({ files }) => ({
      files: files.map((file) => ({
        ...file,
        image: {
          width: 800,
          height: 600,
          hdr: "fake",
          animated: false,
          geo: "none",
          takenAt: null,
        },
      })),
    }));
    const trigger = modal.actions();
    await act(() => trigger.click());
    await act(() => modal.menuItem("Information panel").click());

    const panel = nullthrows(
      modal.dialog.querySelector('section[aria-label="Image information"]'),
    );
    expect(panel.textContent).toContain("SDR (fake HDR)");

    // The note renders inside the dialog, or the top layer would hide it.
    const hint = nullthrows(
      panel.querySelector<HTMLButtonElement>(
        '[aria-label="About this dynamic range"]',
      ),
    );
    const note = nullthrows(
      Array.from(modal.dialog.querySelectorAll('[role="tooltip"]')).find(
        (element) => element.textContent?.includes("HDR"),
      ),
    );
    expect(note.textContent).toContain("metadata declares HDR");
    expect(panel.contains(note)).toBe(false);
    expect(hint.getAttribute("aria-label")).toBe("About this dynamic range");
  });

  it("toggles always full screen and keeps the choice", async () => {
    const modal = await mount();
    const trigger = modal.actions();
    const item = () => modal.menuItem("Always full screen");

    // Off by default, so the row shows no check.
    await act(() => trigger.click());
    expect(item().querySelector(".anticon-check")).toBeNull();

    // Turning it on persists the setting and shows the check.
    await act(() => item().click());
    expect(localStorage.getItem(AUTO_FULLSCREEN_KEY)).toBe("true");
    await act(() => trigger.click());
    expect(item().querySelector(".anticon-check")).not.toBeNull();

    // Turning it off again clears the check.
    await act(() => item().click());
    expect(localStorage.getItem(AUTO_FULLSCREEN_KEY)).toBe("false");
  });
});

describe("PreviewModal paging", () => {
  it("asks for more within 3 of the last image, once per position", async () => {
    const modal = await mount(true, false, {
      names: ["a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg", "f.jpg"],
      initialPos: 1,
      hasMore: true,
    });
    expect(modal.onRequestMore).not.toHaveBeenCalled();

    // c.jpg is 3 before f.jpg.
    await modal.navigate("ArrowRight");
    expect(modal.onRequestMore).toHaveBeenCalledOnce();

    // A re-render at the same position doesn't ask again.
    await modal.updateSession(() => ({ isLoading: false }));
    expect(modal.onRequestMore).toHaveBeenCalledOnce();

    await modal.navigate("ArrowRight");
    expect(modal.onRequestMore).toHaveBeenCalledTimes(2);
  });

  it("asks for more instead of moving past the last image", async () => {
    const modal = await mount(true, false, { initialPos: 2, hasMore: true });
    expect(modal.onRequestMore).toHaveBeenCalledOnce();

    await modal.navigate("ArrowRight");
    expect(modal.onRequestMore).toHaveBeenCalledTimes(2);
    expect(modal.picture()).toBe("c.jpg");
  });

  it("moves onto appended files and drops the + once there are no more", async () => {
    const modal = await mount(true, false, { initialPos: 2, hasMore: true });
    expect(modal.counter()).toBe("3 / 3+");

    await modal.appendFiles(["d.jpg"]);
    expect(modal.counter()).toBe("3 / 4+");
    await modal.navigate("ArrowRight");
    expect(modal.picture()).toBe("d.jpg");

    await modal.updateSession(() => ({ hasMore: false }));
    expect(modal.counter()).toBe("4 / 4");
  });
});

type SetSession = (update: (prev: PreviewSession) => PreviewSession) => void;

const getImageBySize = (frame: Element, size: number) =>
  nullthrows(frame.querySelector<HTMLImageElement>(`img[src*="/${size}/"]`));

const loadImage = (image: HTMLImageElement) => {
  image.decode = async () => {};
  return act(() => void image.dispatchEvent(new Event("load")));
};

/** Call it before `mount`, so motion and timers share the same clock. */
const installFakeClock = () => {
  const realSetTimeout = globalThis.setTimeout;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  onTestFinished(() => void vi.useRealTimers());

  // @faiwer/react runs effects in a zero timeout, and `act` would wait for it forever.
  const fakeSetTimeout = globalThis.setTimeout;
  vi.stubGlobal("setTimeout", (callback: () => void, delay = 0) =>
    (delay > 0 ? fakeSetTimeout : realSetTimeout)(callback, delay),
  );
};

/** Advances the clock of {@link installFakeClock}. */
const wait = (ms: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

/** Call it before `mount`. The zoom spring then moves only in {@link finishSpring}. */
const installFakeFrames = () => {
  vi.useFakeTimers({
    toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"],
  });
  onTestFinished(() => void vi.useRealTimers());
};

/** Runs the spring to its end, plus one frame for rounding. */
const finishSpring = () =>
  act(() => void vi.advanceTimersByTime(SETTLE_MS + 16));

const waitForQuiet = () => wait(QUIET_MS);

type PagingOptions = {
  names?: string[];
  initialPos?: number;
  hasMore?: boolean;
  mime?: string;
  unsupportedImageMimes?: ReadonlySet<string>;
};

const mount = async (
  animate = true,
  large = false,
  {
    names,
    initialPos = 1,
    hasMore = false,
    mime = "image/jpeg",
    unsupportedImageMimes = new Set(),
  }: PagingOptions = {},
) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  const { restore, changeDpr } = installBrowserStubs(animate);

  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
    restore();
    localStorage.removeItem(AUTO_FULLSCREEN_KEY);
  });

  const createFile = (name: string): StorageFile => ({
    kind: "file",
    name,
    originalName: null,
    location: "/",
    size: 1000,
    mime,
    createdAt: null,
    modifiedAt: 0,
    hasPreview: true,
    image: {
      width: large ? 4000 : 800,
      height: large ? 4000 : 800,
      hdr: "none",
      animated: false,
      geo: "none",
      takenAt: null,
    },
  });

  const initial: PreviewSession = {
    initialPos,
    unsupportedImageMimes,
    hasMore,
    isLoading: false,
    files: (
      names ??
      (large
        ? ["a.jpg", "b.jpg", "c.jpg", "d.jpg"]
        : ["a.jpg", "b.jpg", "c.jpg"])
    ).map(createFile),
  };

  const onRequestMore = vi.fn();
  let setSession: SetSession | null = null;

  const Host = () => {
    const [session, set] = useState(initial);
    useAsyncLayoutEffect(() => {
      setSession = set;
    }, []);

    return (
      <PreviewModal
        session={session}
        onRequestMore={onRequestMore}
        onClose={vi.fn()}
      />
    );
  };

  await act(() => root.render(<Host />));

  const dialog = nullthrows(host.querySelector("dialog"));

  const track = nullthrows(
    dialog.querySelector<HTMLElement>(`.${styles.track}`),
  );

  const center = () =>
    nullthrows(track.querySelector<HTMLElement>(`.${frameStyles.center}`));

  const presets = () => [
    ...dialog.querySelectorAll<HTMLElement>("[aria-pressed]"),
  ];
  const preset = (label: string) =>
    nullthrows(presets().find((button) => button.textContent === label));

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

  const dispatchTransitionEnd = (
    element: HTMLElement,
    propertyName = "transform",
  ) =>
    act(() => {
      element.dispatchEvent(
        new TransitionEvent("transitionend", { bubbles: true, propertyName }),
      );
    });

  const actions = () =>
    nullthrows(
      dialog.querySelector<HTMLButtonElement>('[aria-label="More actions"]'),
    );

  /** The open menu row whose text starts with `label`. */
  const menuItem = (label: string) =>
    nullthrows(
      Array.from(
        dialog.querySelectorAll<HTMLElement>('[role="menuitem"]'),
      ).find((element) => element.textContent?.startsWith(label)),
    );

  return {
    dialog,
    track,
    actions,
    menuItem,
    center,
    preset,
    clickPreset: (label: string) => act(() => preset(label).click()),
    activePresets: () =>
      presets()
        .filter((button) => button.getAttribute("aria-pressed") === "true")
        .map((button) => button.textContent),
    onRequestMore,
    picture: () => dialog.getAttribute("aria-label"),
    counter: () =>
      nullthrows(dialog.querySelector(`.${controlsStyles.counter}`))
        .textContent,
    updateSession: (patch: (prev: PreviewSession) => Partial<PreviewSession>) =>
      act(() =>
        nullthrows(setSession)((prev) => ({ ...prev, ...patch(prev) })),
      ),
    appendFiles: (more: string[]) =>
      act(() =>
        nullthrows(setSession)((prev) => ({
          ...prev,
          files: [...prev.files, ...more.map(createFile)],
        })),
      ),
    dispatchTransitionEnd,
    changeDpr,
    navigate: async (key: "ArrowLeft" | "ArrowRight") => {
      await act(
        () => void dialog.dispatchEvent(new KeyboardEvent("keydown", { key })),
      );
      await dispatchTransitionEnd(track);
    },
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

const installFullscreen = () => {
  let fullscreenElement: Element | null = null;
  const request = vi.fn(async () => {
    fullscreenElement = document.documentElement;
  });
  const exit = vi.fn(async () => {
    fullscreenElement = null;
  });
  const overrides = [
    [document, "fullscreenElement", { get: () => fullscreenElement }],
    [document, "exitFullscreen", { value: exit }],
    [document.documentElement, "requestFullscreen", { value: request }],
  ] as const;
  const restore = overrides.map(([target, key, descriptor]) => {
    const original = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, ...descriptor });
    return () => {
      if (original) {
        Object.defineProperty(target, key, original);
      } else {
        Reflect.deleteProperty(target, key);
      }
    };
  });
  onTestFinished(() => restore.forEach((reset) => reset()));

  const change = () =>
    act(() => void document.dispatchEvent(new Event("fullscreenchange")));

  return {
    request,
    exit,
    enter: async () => {
      fullscreenElement = document.documentElement;
      await change();
    },
    leave: async () => {
      fullscreenElement = null;
      await change();
    },
  };
};

const installBrowserStubs = (animate: boolean) => {
  class TransformTransition {
    transitionProperty = "transform";
    playState = "running";
  }
  vi.stubGlobal("CSSTransition", TransformTransition);

  vi.stubGlobal("devicePixelRatio", 2);

  let resolution = new EventTarget();
  vi.stubGlobal("matchMedia", () => {
    resolution = new EventTarget();
    return resolution;
  });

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

  const restore = () => {
    for (const key of Object.keys(methods)) {
      if (original[key]) {
        Object.defineProperty(prototype, key, original[key]);
      } else {
        Reflect.deleteProperty(prototype, key);
      }
    }
    vi.unstubAllGlobals();
  };
  return {
    restore,
    changeDpr: (ratio: number) =>
      act(() => {
        vi.stubGlobal("devicePixelRatio", ratio);
        resolution.dispatchEvent(new Event("change"));
      }),
  };
};
