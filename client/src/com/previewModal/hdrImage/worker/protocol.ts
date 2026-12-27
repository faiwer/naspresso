import type { PixelSize } from "../jpeg/frameSize";

/** Sent once, to start the work. */
export type HdrWorkerRequest = { canvas: OffscreenCanvas; file: Blob };

export type HdrWorkerReply =
  /** The file is readable, and this is its upright size. */
  | { type: "parsed"; size: PixelSize }
  /** The canvas shows the photo. The worker is no longer needed. */
  | { type: "drawn" }
  | { type: "failed"; message: string };
