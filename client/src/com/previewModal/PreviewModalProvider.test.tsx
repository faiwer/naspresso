import { createRoot } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { usePreviewModalContextX } from "./context";
import { PreviewModalProvider } from "./PreviewModalProvider";

vi.mock("./PreviewModal", () => ({
  PreviewModal: ({ onClose }: { onClose: () => void }) => (
    <button className="close" onClick={onClose} />
  ),
}));

describe("preview fullscreen", () => {
  it("waits for fullscreen before showing the preview and exits on close", async () => {
    const preview = await mount();
    await preview.open();
    expect(preview.request).toHaveBeenCalledOnce();
    expect(preview.isOpen()).toBe(false);

    await preview.enterFullscreen();
    expect(preview.isOpen()).toBe(true);
    await preview.close();
    expect(preview.isOpen()).toBe(false);
    expect(preview.exit).toHaveBeenCalledOnce();
  });

  it("preserves fullscreen that was already active", async () => {
    const preview = await mount();
    await preview.enterFullscreen();
    await preview.open();
    await preview.close();
    expect(preview.request).not.toHaveBeenCalled();
    expect(preview.exit).not.toHaveBeenCalled();
  });

  it("still opens if the browser rejects fullscreen", async () => {
    const preview = await mount();
    await preview.open();
    await preview.rejectFullscreen();
    expect(preview.isOpen()).toBe(true);
    await preview.close();
    expect(preview.exit).not.toHaveBeenCalled();
  });

  it("does not request fullscreen with a fine pointer", async () => {
    const preview = await mount(false);
    await preview.open();
    expect(preview.isOpen()).toBe(true);
    expect(preview.request).not.toHaveBeenCalled();
  });
});

const mount = async (coarse = true) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  let fullscreenElement: Element | null = null;
  const request = vi.fn();
  const exit = vi.fn(async () => {
    fullscreenElement = null;
  });

  const fullscreen = Promise.withResolvers<void>();
  request.mockReturnValue(fullscreen.promise);

  const overrides = [
    [window, "matchMedia", { value: () => ({ matches: coarse }) }],
    [document, "fullscreenEnabled", { value: true }],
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

  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
    restore.forEach((reset) => reset());
  });

  const Open = () => {
    const { openPreviewModal } = usePreviewModalContextX();
    return (
      <button
        className="open"
        onClick={() => openPreviewModal([file], 0, [])}
      />
    );
  };

  await act(() =>
    root.render(
      <PreviewModalProvider>
        <Open />
      </PreviewModalProvider>,
    ),
  );

  const click = (selector: string) =>
    act(() =>
      nullthrows(host.querySelector<HTMLButtonElement>(selector)).click(),
    );

  return {
    open: () => click(".open"),
    close: () => click(".close"),
    isOpen: () => host.querySelector(".close") != null,
    enterFullscreen: () =>
      act(() => {
        fullscreenElement = document.documentElement;
        fullscreen.resolve();
      }),
    rejectFullscreen: () =>
      act(() => fullscreen.reject(new TypeError("Fullscreen not allowed"))),
    request,
    exit,
  };
};

const file: StorageFile = {
  kind: "file",
  name: "photo.jpg",
  originalName: null,
  size: 1000,
  mime: "image/jpeg",
  createdAt: null,
  modifiedAt: 0,
  hasPreview: true,
  image: { width: 800, height: 800, hdr: "none", animated: false },
};
