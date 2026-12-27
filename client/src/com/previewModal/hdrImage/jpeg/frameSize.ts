import { readSegments } from "./segments";

export type PixelSize = { width: number; height: number };

/** The stored size from the frame header. `null` when there is none. */
export const readFrameSize = (jpeg: Uint8Array): PixelSize | null => {
  for (const { marker, body } of readSegments(jpeg)) {
    if (isFrameHeader(marker) && body.length >= 5) {
      return {
        height: (body[1] << 8) | body[2],
        width: (body[3] << 8) | body[4],
      };
    }
  }
  return null;
};

/** SOF0 to SOF15, without the other markers that share the range. */
const isFrameHeader = (marker: number) =>
  marker >= 0xc0 &&
  marker <= 0xcf &&
  marker !== 0xc4 &&
  marker !== 0xc8 &&
  marker !== 0xcc;
