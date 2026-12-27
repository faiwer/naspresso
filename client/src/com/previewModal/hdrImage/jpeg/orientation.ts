import { APP1, readSegments, stripSegmentId } from "./segments";
import { parseTiff } from "./tiff";

/** EXIF orientation: how to turn the stored pixels upright. 1 is upright. */
export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/**
 * Reads the EXIF orientation and overwrites it with 1 in place, so a decoder
 * returns the pixels as stored.
 */
export const takeOrientation = (jpeg: Uint8Array): Orientation => {
  for (const segment of readSegments(jpeg)) {
    const exif = stripSegmentId(segment, APP1, EXIF_ID);
    if (exif) {
      const tiff = parseTiff(exif);
      const entry = tiff?.entries.find(({ tag }) => tag === ORIENTATION_TAG);
      if (!tiff || !entry) return 1;

      const value = tiff.view.getUint16(entry.valueAt, tiff.littleEndian);
      tiff.view.setUint16(entry.valueAt, 1, tiff.littleEndian);
      return isOrientation(value) ? value : 1;
    }
  }
  return 1;
};

/** Whether the upright picture has the stored width and height swapped. */
export const isSideways = (orientation: Orientation): boolean =>
  orientation >= 5;

const isOrientation = (value: number): value is Orientation =>
  value >= 1 && value <= 8;

const EXIF_ID = "Exif\0\0";
const ORIENTATION_TAG = 0x0112;
