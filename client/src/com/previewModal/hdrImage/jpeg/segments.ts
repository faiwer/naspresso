/** One marker segment of a JPEG, before the image data. */
export type JpegSegment = {
  marker: number;
  /** Offset of `body` in the file. */
  start: number;
  body: Uint8Array;
};

/** The segments before the image data. Nothing if `jpeg` isn't a JPEG. */
export function* readSegments(jpeg: Uint8Array): Generator<JpegSegment> {
  if (jpeg[0] !== 0xff || jpeg[1] !== SOI) return;

  let at = 2;
  while (at + 4 <= jpeg.length) {
    if (jpeg[at] !== 0xff) return;

    // Any number of 0xFF fill bytes may precede the marker code.
    while (jpeg[at + 1] === 0xff) {
      at += 1;
    }
    const marker = jpeg[at + 1];
    at += 2;
    if (isStandalone(marker)) continue;
    if (marker === SOS || marker === EOI) return;

    const length = (jpeg[at] << 8) | jpeg[at + 1];
    const end = at + length;
    if (length < 2 || end > jpeg.length) return;

    yield { marker, start: at + 2, body: jpeg.subarray(at + 2, end) };
    at = end;
  }
}

/** What follows `id` in a segment of the type `marker`. `null` for others. */
export const stripSegmentId = (
  segment: JpegSegment,
  marker: number,
  id: string,
): Uint8Array | null => {
  if (segment.marker !== marker) return null;

  for (let i = 0; i < id.length; i++) {
    if (segment.body[i] !== id.charCodeAt(i)) return null;
  }
  return segment.body.subarray(id.length);
};

export const APP1 = 0xe1;
export const APP2 = 0xe2;

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;

/** Markers without a length or body. */
const isStandalone = (marker: number) =>
  marker === 0x01 || (marker >= 0xd0 && marker <= SOI);
