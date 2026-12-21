import { createRoot } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import {
  usePreviewModalContextX,
  type PreviewHandle,
  type PreviewSession,
} from "./context";
import { PreviewModalProvider } from "./PreviewModalProvider";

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
    <div className="modal" data-session={JSON.stringify(session)}>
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

const mount = async (coarse = true, paged = true) => {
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
        onClick={() => {
          handle = openPreviewModal({
            files: [file],
            initialPos: 0,
            segments: [],
            onNearEnd: paged ? onNearEnd : undefined,
            onClose,
          });
        }}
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
    onNearEnd,
    onClose,
    handle: () => nullthrows(handle),
    requestMore: () => click(".more"),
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
  size: 1000,
  mime: "image/jpeg",
  createdAt: null,
  modifiedAt: 0,
  hasPreview: true,
  image: { width: 800, height: 800, hdr: "none", animated: false },
};

const other: StorageFile = { ...file, name: "other.jpg" };
