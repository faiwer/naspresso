import { fetchBlob } from "../../../api/core";
import { trackError } from "../../../core/errors/trackError";
import { drawInWorker } from "./drawInWorker";
import type { PixelSize } from "./jpeg/frameSize";

/** The part of `<img>` that `HdrImage` imitates. */
export type ImageHandle = Pick<
  HTMLImageElement,
  "complete" | "naturalWidth" | "naturalHeight" | "decode" | "removeAttribute"
>;

type ImageEvents = {
  onLoad: () => void;
  onError: () => void;
};

type StartableImageHandle = ImageHandle & {
  /** Loads the file and draws it on the canvas. */
  start: (canvas: HTMLCanvasElement, events: ImageEvents) => Promise<void>;
};

/**
 * Loads `src` the way `<img>` does: `onLoad` comes when the size is known, and
 * `decode` resolves when the picture can be shown.
 */
export const createImageHandle = (src: string): StartableImageHandle => {
  const { signal, abort } = createAbort();
  const drawn = Promise.withResolvers<void>();
  // A failure before `onLoad` is reported by `onError`, with no one awaiting.
  drawn.promise.catch(() => {});

  let size: PixelSize | null = null;
  let complete = false;

  return {
    get complete() {
      return complete;
    },
    get naturalWidth() {
      return size?.width ?? 0;
    },
    get naturalHeight() {
      return size?.height ?? 0;
    },
    decode: () => drawn.promise,
    removeAttribute: (name) => {
      if (name === "src") {
        abort();
      }
    },
    start: async (canvas, { onLoad, onError }) => {
      try {
        const file = await fetchBlob(src, {
          signal,
          cache: loadedUrls.has(src) ? "force-cache" : "default",
        });
        loadedUrls.add(src);
        signal.throwIfAborted();
        await drawInWorker({
          canvas,
          file,
          signal,
          onParsed: (parsed) => {
            size = parsed;
            complete = true;
            onLoad();
          },
        });
        drawn.resolve();
      } catch (error) {
        if (signal.aborted) return;

        trackError(error, { feature: "preview", origin: "HdrImage" });
        drawn.reject(error);
        if (!complete) {
          complete = true;
          onError();
        }
      }
    },
  };
};

/**
 * Files downloaded since the page load. Like `<img>`, they are reused without
 * asking the server, and a page reload checks them for changes again.
 */
const loadedUrls = new Set<string>();

const createAbort = () => {
  const controller = new AbortController();
  return { signal: controller.signal, abort: () => controller.abort() };
};
