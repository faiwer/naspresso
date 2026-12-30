import { createRoot, useState } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished, vi, type Mock } from "vitest";

import type { StorageEntry, StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import { useErrorToast } from "../../core/hooks/useErrorToast";
import {
  PreviewModalContext,
  type PreviewHandle,
  type PreviewModalApi,
} from "../previewModal/context";
import { useOpenStorageImage } from "./useOpenStorageImage";
import type { StorageFeed } from "./useStorageFeed";

vi.mock("../../core/hooks/useErrorToast", () => ({ useErrorToast: vi.fn() }));

describe("useOpenStorageImage", () => {
  it("opens the clicked image among the images only", async () => {
    const hook = await mount([dir("sub"), image("a"), doc("x"), image("b")]);
    await hook.open("b");

    const args = hook.args();
    expect(names(args.files)).toEqual(["a.jpg", "b.jpg"]);
    expect(args.initialPos).toBe(1);
  });

  it("tells apart images with the same name in different folders", async () => {
    const paris = { ...image("a"), location: "/paris" };
    const rome = { ...image("a"), location: "/rome" };
    const hook = await mount([paris, rome]);

    // Matching by name alone would open the Paris one.
    await hook.openFile(rome);
    expect(hook.args().initialPos).toBe(1);
  });

  it("ends right away when the feed has nothing more", async () => {
    const hook = await mount([image("a")], { canLoadMore: false });
    await hook.open("a");
    expect(hook.handle.end).toHaveBeenCalledOnce();
  });

  it("doesn't end while a page is on the way", async () => {
    const hook = await mount([image("a")], {
      canLoadMore: false,
      isLoading: true,
    });
    await hook.open("a");
    expect(hook.handle.end).not.toHaveBeenCalled();
  });

  it("pages past batches without images and appends only images", async () => {
    const hook = await mount([image("a"), image("b")]);
    await hook.open("a");
    expect(hook.feed.loadMore).not.toHaveBeenCalled();

    await hook.nearEnd();
    expect(hook.feed.loadMore).toHaveBeenCalledOnce();

    // A page of folders and documents gives the preview nothing, so the hook
    // asks for the next one.
    await hook.loadPage([dir("sub"), doc("x")]);
    expect(hook.handle.append).not.toHaveBeenCalled();
    expect(hook.feed.loadMore).toHaveBeenCalledTimes(2);

    await hook.loadPage([doc("y"), image("c")], { canLoadMore: false });
    expect(hook.handle.append).toHaveBeenCalledExactlyOnceWith([image("c")]);
    expect(hook.feed.loadMore).toHaveBeenCalledTimes(2);
    expect(hook.handle.end).not.toHaveBeenCalled();

    // Asking again on the last page ends the preview's list.
    await hook.nearEnd();
    expect(hook.handle.end).toHaveBeenCalledOnce();
    expect(hook.feed.loadMore).toHaveBeenCalledTimes(2);
  });

  it("forwards pages the grid loads without being asked", async () => {
    const hook = await mount([image("a")]);
    await hook.open("a");

    await hook.loadPage([image("b"), doc("x")]);
    expect(hook.handle.append).toHaveBeenCalledExactlyOnceWith([image("b")]);
    expect(hook.feed.loadMore).not.toHaveBeenCalled();
  });

  it("fails once per error and retries it on the next request", async () => {
    const hook = await mount([image("a")]);
    await hook.open("a");
    await hook.nearEnd();
    expect(hook.feed.loadMore).toHaveBeenCalledOnce();

    const offline = new Error("offline");
    await hook.update({ isLoading: false, canLoadMore: false, error: offline });
    expect(hook.handle.fail).toHaveBeenCalledOnce();
    expect(lastToast()).toBe(offline);

    await hook.nearEnd();
    expect(hook.feed.retry).toHaveBeenCalledOnce();
    expect(hook.handle.fail).toHaveBeenCalledOnce();

    const stillOffline = new Error("still offline");
    await hook.update({ isLoading: true, error: null });
    await hook.update({ isLoading: false, error: stillOffline });
    expect(hook.handle.fail).toHaveBeenCalledTimes(2);
    expect(lastToast()).toBe(stillOffline);
  });

  it("closes the preview when the listing restarts", async () => {
    const hook = await mount([image("a"), image("b")]);
    await hook.open("a");

    await hook.update({ items: [], isLoading: true });
    expect(hook.handle.close).toHaveBeenCalledOnce();
  });

  it("stops feeding the preview once it closes", async () => {
    const hook = await mount([image("a")]);
    await hook.open("a");
    await act(() => hook.args().onClose?.());

    await hook.loadPage([image("b")]);
    expect(hook.handle.append).not.toHaveBeenCalled();
    expect(lastToast()).toBe(null);
  });
});

const mount = async (
  items: StorageEntry[],
  overrides: Partial<StorageFeed> = {},
) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
    vi.mocked(useErrorToast).mockClear();
  });

  const feed = createFeed(items, overrides);
  const handle: MockHandle = {
    append: vi.fn(),
    fail: vi.fn(),
    end: vi.fn(),
    close: vi.fn(),
  };
  const openPreviewModal = vi.fn<PreviewModalApi["openPreviewModal"]>(
    () => handle,
  );
  let latest: Rendered | null = null;

  await act(() =>
    root.render(
      <PreviewModalContext.Provider value={{ openPreviewModal }}>
        <Probe
          initialFeed={feed}
          onRender={(rendered) => {
            latest = rendered;
          }}
        />
      </PreviewModalContext.Provider>,
    ),
  );

  const current = () => nullthrows(latest);
  const args = () => nullthrows(openPreviewModal.mock.lastCall)[0];
  const update = (patch: Partial<StorageFeed>) =>
    act(() => current().setFeed((prev) => ({ ...prev, ...patch })));
  const openFile = (file: StorageFile) => act(() => current().openImage(file));

  return {
    feed,
    handle,
    args,
    update,
    openFile,
    open: (name: string) => openFile(image(name)),
    nearEnd: () => act(() => args().onNearEnd?.()),
    /** One page arrives: loading, then its entries. */
    loadPage: async (
      entries: StorageEntry[],
      patch: Partial<StorageFeed> = {},
    ) => {
      await update({ isLoading: true, canLoadMore: false });
      await act(() =>
        current().setFeed((prev) => ({
          ...prev,
          items: [...prev.items, ...entries],
          isLoading: false,
          canLoadMore: true,
          ...patch,
        })),
      );
    },
  };
};

type MockHandle = { [Key in keyof PreviewHandle]: Mock<PreviewHandle[Key]> };

type Rendered = {
  openImage: (file: StorageFile) => void;
  setFeed: (update: (prev: StorageFeed) => StorageFeed) => void;
};

type ProbeProps = {
  initialFeed: StorageFeed;
  onRender: (rendered: Rendered) => void;
};

const Probe = ({ initialFeed, onRender }: ProbeProps) => {
  const [feed, setFeed] = useState(initialFeed);
  const openImage = useOpenStorageImage(feed);

  useAsyncLayoutEffect(() => onRender({ openImage, setFeed }));

  return null;
};

const createFeed = (
  items: StorageEntry[],
  overrides: Partial<StorageFeed>,
): StorageFeed => ({
  items,
  total: null,
  isLoading: false,
  error: null,
  canLoadMore: true,
  loadMore: vi.fn(),
  retry: vi.fn(),
  reload: vi.fn(),
  encryption: "none",
  lockAt: null,
  unlock: vi.fn(),
  lock: vi.fn(),
  postpone: vi.fn(),
  ...overrides,
});

const lastToast = () => vi.mocked(useErrorToast).mock.lastCall?.[0];

const names = (files: StorageFile[]) => files.map((file) => file.name);

const dir = (name: string): StorageEntry => ({
  kind: "dir",
  name,
  location: "/photos",
  modifiedAt: 0,
  createdAt: null,
});

const doc = (name: string): StorageFile => ({
  kind: "file",
  name: `${name}.pdf`,
  location: "/photos",
  originalName: null,
  size: 1000,
  mime: "application/pdf",
  createdAt: null,
  modifiedAt: 0,
  hasPreview: false,
  image: null,
});

const image = (name: string): StorageFile => ({
  ...doc(name),
  name: `${name}.jpg`,
  mime: "image/jpeg",
  hasPreview: true,
  image: {
    width: 800,
    height: 800,
    hdr: "none",
    animated: false,
    geo: "none",
    takenAt: null,
  },
});
