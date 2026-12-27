import type { PixelSize } from "./jpeg/frameSize";
import type { HdrWorkerReply, HdrWorkerRequest } from "./worker/protocol";

type DrawInWorkerArgs = {
  canvas: HTMLCanvasElement;
  file: Blob;
  signal: AbortSignal;
  /** The file is readable, but not drawn yet. */
  onParsed: (size: PixelSize) => void;
};

/**
 * Draws the photo on the canvas in a background thread. Resolves when it's
 * shown. An abort stops the thread and leaves the promise pending.
 */
export const drawInWorker = ({
  canvas,
  file,
  signal,
  onParsed,
}: DrawInWorkerArgs): Promise<void> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./worker/hdrImage.worker.ts", import.meta.url),
      { type: "module" },
    );
    signal.addEventListener("abort", () => worker.terminate());

    const onReply = ({ data }: MessageEvent<HdrWorkerReply>) => {
      if (data.type === "parsed") {
        onParsed(data.size);
        return;
      }

      // The canvas keeps its picture, and the GPU frees the decoded sources,
      // which take as much memory as the canvas itself.
      worker.terminate();
      if (data.type === "drawn") {
        resolve();
      } else {
        reject(new Error(data.message));
      }
    };
    worker.addEventListener("message", onReply, { signal });
    worker.addEventListener(
      "error",
      (event) => {
        worker.terminate();
        reject(new Error(event.message || "The HDR worker failed to load"));
      },
      { signal },
    );

    const offscreen = canvas.transferControlToOffscreen();
    const request: HdrWorkerRequest = { canvas: offscreen, file };
    worker.postMessage(request, [offscreen]);
  });
