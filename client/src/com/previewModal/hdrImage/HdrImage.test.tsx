import { createRoot } from "react";
import { act } from "react/testing";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { fetchBlob } from "../../../api/core";
import { trackError } from "../../../core/errors/trackError";
import { nullthrows } from "../../../core/helpers/nullthrows";
import type { ImageHandle } from "./createImageHandle";
import { HdrImage } from "./HdrImage";
import type { HdrWorkerReply } from "./worker/protocol";

vi.mock("../../../api/core", () => ({ fetchBlob: vi.fn() }));
vi.mock("../../../core/errors/trackError", () => ({ trackError: vi.fn() }));

describe("HdrImage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workers.length = 0;
    vi.stubGlobal("Worker", FakeWorker);
    HTMLCanvasElement.prototype.transferControlToOffscreen = () =>
      ({}) as OffscreenCanvas;
    vi.mocked(fetchBlob).mockResolvedValue(new Blob());
  });

  it("reports the size first and decodes once the picture is drawn", async () => {
    const { image, onLoad, onError } = await mount();
    expect(image.complete).toBe(false);

    // The size is known long before the picture is drawn.
    await reply({ type: "parsed", size: { width: 300, height: 400 } });
    expect(onLoad).toHaveBeenCalledOnce();
    expect(image.complete).toBe(true);
    expect([image.naturalWidth, image.naturalHeight]).toEqual([300, 400]);

    const onDecoded = vi.fn();
    void image.decode().then(onDecoded);
    await act(() => {});
    expect(onDecoded).not.toHaveBeenCalled();

    // A live worker would hold the decoded sources in the GPU memory.
    await reply({ type: "drawn" });
    expect(onDecoded).toHaveBeenCalledOnce();
    expect(workers[0].terminate).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports an unreadable file as a load error", async () => {
    const { onLoad, onError } = await mount();

    await reply({ type: "failed", message: "No usable gain map" });
    expect(onError).toHaveBeenCalledOnce();
    expect(onLoad).not.toHaveBeenCalled();
    expect(trackError).toHaveBeenCalledOnce();
  });

  it("rejects the decode when the drawing fails", async () => {
    const { image, onError } = await mount();
    await reply({ type: "parsed", size: { width: 300, height: 400 } });
    const decoded = expect(image.decode()).rejects.toThrow("device lost");

    // The file did load, so it's not a load error.
    await reply({ type: "failed", message: "device lost" });
    await decoded;
    expect(onError).not.toHaveBeenCalled();
  });

  it("stops quietly when the image is removed", async () => {
    const { unmount, onError } = await mount();
    const { signal } = nullthrows(vi.mocked(fetchBlob).mock.lastCall?.[1]);

    await unmount();
    expect(signal?.aborted).toBe(true);
    expect(workers[0].terminate).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(trackError).not.toHaveBeenCalled();
  });

  it("doesn't start a worker for an image removed during the download", async () => {
    const download = Promise.withResolvers<Blob>();
    vi.mocked(fetchBlob).mockReturnValue(download.promise);
    const { unmount } = await mount();
    await unmount();

    // The response may be complete by the time of the abort.
    await act(() => download.resolve(new Blob()));
    expect(workers).toHaveLength(0);
    expect(trackError).not.toHaveBeenCalled();
  });

  it("asks the server about a file only until it's downloaded once", async () => {
    const src = "/api/storage/file/repeated.jpg";
    const getCacheMode = () => vi.mocked(fetchBlob).mock.lastCall?.[1]?.cache;

    // A failed download leaves nothing to reuse.
    vi.mocked(fetchBlob).mockRejectedValueOnce(new Error("offline"));
    const failed = await mount(src);
    expect(getCacheMode()).toBe("default");
    await failed.unmount();

    // The file could have changed since the previous page load.
    const first = await mount(src);
    expect(getCacheMode()).toBe("default");
    await first.unmount();

    // Swiping back must not download it again, even if the server never
    // answers with a 304.
    await mount(src);
    expect(getCacheMode()).toBe("force-cache");
  });
});

const workers: FakeWorker[] = [];

class FakeWorker extends EventTarget {
  postMessage = vi.fn();
  terminate = vi.fn();

  constructor() {
    super();
    workers.push(this);
  }
}

const reply = (data: HdrWorkerReply) =>
  act(
    () => void workers[0].dispatchEvent(new MessageEvent("message", { data })),
  );

const mount = async (src = "/api/storage/file/photo.jpg") => {
  const onLoad = vi.fn();
  const onError = vi.fn();
  const imageRef: { current: ImageHandle | null } = { current: null };
  const host = document.createElement("div");
  const root = createRoot(host);

  let mounted = true;
  const unmount = async () => {
    if (mounted) {
      mounted = false;
      await act(() => root.unmount());
    }
  };
  onTestFinished(unmount);

  await act(() =>
    root.render(
      <HdrImage
        ref={imageRef}
        src={src}
        alt="photo.jpg"
        onLoad={onLoad}
        onError={onError}
      />,
    ),
  );
  return { image: nullthrows(imageRef.current), onLoad, onError, unmount };
};
