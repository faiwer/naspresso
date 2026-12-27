import { APP2, readSegments, stripSegmentId } from "./segments";
import { parseTiff } from "./tiff";

/**
 * The second image of an MPF file: the gain map, a JPEG of its own appended
 * after the photo. `null` when the file has no usable index.
 */
export const findSecondImage = (jpeg: Uint8Array): Uint8Array | null => {
  for (const segment of readSegments(jpeg)) {
    const index = stripSegmentId(segment, APP2, MPF_ID);
    if (index) {
      const range = readSecondRange(index);
      if (!range) return null;

      // Offsets in the index are relative to the index itself.
      const start = segment.start + MPF_ID.length + range.offset;
      const end = start + range.size;
      return end <= jpeg.length ? jpeg.subarray(start, end) : null;
    }
  }
  return null;
};

const readSecondRange = (index: Uint8Array) => {
  const tiff = parseTiff(index);
  const entry = tiff?.entries.find(({ tag }) => tag === MP_ENTRY_TAG);
  if (!tiff || !entry) return null;

  const { view, littleEndian } = tiff;
  const length = view.getUint32(entry.valueAt - 4, littleEndian);
  const second = view.getUint32(entry.valueAt, littleEndian) + MP_ENTRY_LENGTH;
  if (length < 2 * MP_ENTRY_LENGTH || second + 12 > index.length) return null;

  return {
    size: view.getUint32(second + 4, littleEndian),
    offset: view.getUint32(second + 8, littleEndian),
  };
};

const MPF_ID = "MPF\0";
/** The MPF tag listing the images, 16 bytes each. */
const MP_ENTRY_TAG = 0xb002;
const MP_ENTRY_LENGTH = 16;
