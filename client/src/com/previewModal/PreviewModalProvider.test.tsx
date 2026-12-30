import { createRoot } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { AUTO_FULLSCREEN_KEY } from "./autoFullscreen";
import {
  useIsPreviewModalOpen,
  usePreviewModalContextX,
  type PreviewHandle,
  type PreviewSession,
} from "./context";
import { getUnsupportedImageMimes } from "./formats/imageFormatSupport";
import { PreviewModalProvider } from "./PreviewModalProvider";

vi.mock("./formats/imageFormatSupport", () => ({
  getUnsupportedImageMimes: vi.fn(),
}));

vi.mock("./PreviewModal", () => ({
  PreviewModal: ({
    session,
    onRequestMore,
    onClose,
  }: {
    session: PreviewSession;
    onRequestMore: () => void;
    onClose: () => void;
  }) => (
    <div
      className="modal"
      data-session={JSON.stringify(session)}
      data-unsupported={JSON.stringify([...session.unsupportedImageMimes])}
    >
      <button className="more" onClick={onRequestMore} />
      <button className="close" onClick={onClose} />
    </div>
  ),
}));

describe("preview fullscreen", () => {
  it("waits for fullscreen before showing the preview and exits on close", async () => {
    const preview = await mount();
    await preview.open();
    expect(preview.request).toHaveBeenCalledOnce();
    expect(preview.isOpen()).toBe(false);

    // The page must not react to the modal until the modal covers it.
    expect(preview.isBgPagePaused()).toBe(false);

    await preview.enterFullscreen();
    expect(preview.isOpen()).toBe(true);
    expect(preview.isBgPagePaused()).toBe(true);
    await preview.close();
    expect(preview.isOpen()).toBe(false);
    expect(preview.isBgPagePaused()).toBe(false);
    expect(preview.exit).toHaveBeenCalledOnce();
  });

  it("exits a fullscreen that was already active", async () => {
    const preview = await mount();
    await preview.enterFullscreen();
    await preview.open();
    await preview.close();
    expect(preview.request).not.toHaveBeenCalled();
    expect(preview.exit).toHaveBeenCalledOnce();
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

    // The user toggles fullscreen from the preview's own button.
    await preview.enterFullscreen();
    await preview.close();
    expect(preview.exit).toHaveBeenCalledOnce();
  });

  it("requests fullscreen for a fine pointer when the setting is on", async () => {
    const preview = await mount(false, true, Promise.resolve(new Set()), true);
    await preview.open();
    expect(preview.request).toHaveBeenCalledOnce();
    expect(preview.isOpen()).toBe(false);

    // The dialog waits for fullscreen, same as a coarse-pointer opening.
    await preview.enterFullscreen();
    expect(preview.isOpen()).toBe(true);
  });
});

describe("preview handle", () => {
  it("asks once per request and applies append, fail and end", async () => {
    const preview = await mount(false);
    await preview.open();
    // With `onNearEnd` given, more files may follow the opened one.
    expect(preview.session()).toMatchObject({
      hasMore: true,
      isLoading: false,
    });

    // The second request comes while the first is pending, so the caller
    // hears about it once.
    await preview.requestMore();
    await preview.requestMore();
    expect(preview.onNearEnd).toHaveBeenCalledOnce();
    expect(preview.session().isLoading).toBe(true);

    // The caller answers with a file: it's added after the last one.
    await act(() => preview.handle().append([other]));
    expect(names(preview.session().files)).toEqual(["photo.jpg", "other.jpg"]);
    expect(preview.session().isLoading).toBe(false);

    // A failed request stops the loading, but more files may still follow.
    await preview.requestMore();
    await act(() => preview.handle().fail());
    expect(preview.session()).toMatchObject({
      hasMore: true,
      isLoading: false,
    });

    // The caller has nothing more.
    await preview.requestMore();
    expect(preview.onNearEnd).toHaveBeenCalledTimes(3);
    await act(() => preview.handle().end());
    expect(preview.session()).toMatchObject({
      hasMore: false,
      isLoading: false,
    });

    // So later requests don't reach it.
    await preview.requestMore();
    expect(preview.onNearEnd).toHaveBeenCalledTimes(3);
  });

  it("keeps updates made before fullscreen resolves", async () => {
    const preview = await mount();
    await preview.open();
    // The caller updates the session while the modal waits for fullscreen.
    await act(() => {
      preview.handle().append([other]);
      preview.handle().end();
    });
    expect(preview.isOpen()).toBe(false);

    // The modal shows up with both updates applied.
    await preview.enterFullscreen();
    expect(names(preview.session().files)).toEqual(["photo.jpg", "other.jpg"]);
    expect(preview.session().hasMore).toBe(false);
  });

  it("has nothing more without onNearEnd", async () => {
    // The caller passes no `onNearEnd`: the opened files are everything.
    const preview = await mount(false, false);
    await preview.open();
    expect(preview.session().hasMore).toBe(false);

    // There's nobody to ask, so the modal doesn't start loading.
    await preview.requestMore();
    expect(preview.session().isLoading).toBe(false);
  });

  it("calls onClose whether the user or the handle closes it", async () => {
    // The user closes the modal.
    const preview = await mount(false);
    await preview.open();
    await preview.close();
    expect(preview.onClose).toHaveBeenCalledOnce();

    // The caller closes it, e.g. on a folder lock.
    await preview.open();
    await act(() => preview.handle().close());
    expect(preview.isOpen()).toBe(false);
    expect(preview.onClose).toHaveBeenCalledTimes(2);
  });
});

describe("preview image format support", () => {
  it("starts on mount and waits for the results without fullscreen", async () => {
    // The provider starts checking support before anyone opens the modal.
    const formats = Promise.withResolvers<ReadonlySet<string>>();
    const preview = await mount(false, true, formats.promise);
    expect(getUnsupportedImageMimes).toHaveBeenCalledOnce();

    // With a fine pointer, only the format check can hold up the opening.
    await preview.open();
    expect(preview.isOpen()).toBe(false);
    expect(preview.request).not.toHaveBeenCalled();

    // The modal opens with the failed MIME type available for source selection.
    await act(() => formats.resolve(new Set(["image/heic"])));
    expect(preview.isOpen()).toBe(true);
    expect(preview.unsupportedImageMimes()).toEqual(["image/heic"]);
  });

  it("waits for fullscreen even if the format check finishes first", async () => {
    // A coarse-pointer opening requests fullscreen while the check is pending.
    const formats = Promise.withResolvers<ReadonlySet<string>>();
    const preview = await mount(true, true, formats.promise);
    await preview.open();
    expect(preview.request).toHaveBeenCalledOnce();

    // Finishing the check first must not show the modal before fullscreen.
    await act(() => formats.resolve(new Set()));
    expect(preview.isOpen()).toBe(false);

    // The dialog can now enter the top layer above the fullscreen element.
    await preview.enterFullscreen();
    expect(preview.isOpen()).toBe(true);
  });

  it("does not show a closed opening when the format check settles", async () => {
    // The caller can cancel an opening before the check settles.
    const formats = Promise.withResolvers<ReadonlySet<string>>();
    const preview = await mount(false, true, formats.promise);
    await preview.open();
    await act(() => preview.handle().close());

    // Completing the check must not bring back the cancelled opening.
    await act(() => formats.resolve(new Set()));
    expect(preview.isOpen()).toBe(false);

    // A new opening can still use the completed result.
    await preview.open();
    expect(preview.isOpen()).toBe(true);
  });
});

const mount = async (
  coarse = true,
  paged = true,
  formatCheck: Promise<ReadonlySet<string>> = Promise.resolve(new Set()),
  autoFullscreen = false,
) => {
  vi.mocked(getUnsupportedImageMimes).mockReset().mockReturnValue(formatCheck);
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

  const onNearEnd = vi.fn();
  const onClose = vi.fn();
  let handle: PreviewHandle | null = null;

  const Open = () => {
    const { openPreviewModal } = usePreviewModalContextX();
    return (
      <button
        className="open"
        data-modal-open={String(useIsPreviewModalOpen())}
        onClick={() => {
          handle = openPreviewModal({
            files: [file],
            initialPos: 0,
            onNearEnd: paged ? onNearEnd : undefined,
            onClose,
          });
        }}
      />
    );
  };

  if (autoFullscreen) {
    localStorage.setItem(AUTO_FULLSCREEN_KEY, "true");
  }
  onTestFinished(() => localStorage.removeItem(AUTO_FULLSCREEN_KEY));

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
    isBgPagePaused: () =>
      host.querySelector<HTMLElement>(".open")?.dataset.modalOpen === "true",
    enterFullscreen: () =>
      act(async () => {
        fullscreenElement = document.documentElement;
        fullscreen.resolve();
        await fullscreen.promise;
      }),
    rejectFullscreen: () =>
      act(async () => {
        fullscreen.reject(new TypeError("Fullscreen not allowed"));
        await fullscreen.promise.catch(() => null);
      }),
    request,
    exit,
    onNearEnd,
    onClose,
    handle: () => nullthrows(handle),
    requestMore: () => click(".more"),
    unsupportedImageMimes: (): string[] =>
      JSON.parse(
        nullthrows(
          host.querySelector<HTMLElement>(".modal")?.dataset.unsupported,
        ),
      ),
    session: (): PreviewSession =>
      JSON.parse(
        nullthrows(
          nullthrows(host.querySelector<HTMLElement>(".modal")).dataset.session,
        ),
      ),
  };
};

const names = (files: StorageFile[]) => files.map((item) => item.name);

const file: StorageFile = {
  kind: "file",
  name: "photo.jpg",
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
};

const other: StorageFile = { ...file, name: "other.jpg" };
