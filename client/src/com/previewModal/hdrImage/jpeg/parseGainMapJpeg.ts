import { readColorSpace, type ColorSpace } from "./colorSpace";
import { readFrameSize, type PixelSize } from "./frameSize";
import { readGainMapMetadata, type GainMapMetadata } from "./gainMapMetadata";
import { isSideways, takeOrientation, type Orientation } from "./orientation";
import { findSecondImage } from "./secondImage";

/** A photo and its gain map, ready to decode. */
export type GainMapJpeg = {
  /** The file up to the gain map. */
  photo: Uint8Array<ArrayBuffer>;
  /** The gain map, a JPEG of its own. */
  gainMap: Uint8Array<ArrayBuffer>;
  metadata: GainMapMetadata;
  colorSpace: ColorSpace;
  /** How to turn the stored pixels of both images upright. */
  orientation: Orientation;
  /** Upright size of the photo. */
  size: PixelSize;
};

/**
 * Splits a gain-map JPEG (Ultra HDR, ISO 21496-1) into what is needed to draw
 * it. Throws when it can't be drawn. Resets the orientation tags in `file`, so
 * both images decode as stored.
 */
export const parseGainMapJpeg = (
  file: Uint8Array<ArrayBuffer>,
): GainMapJpeg => {
  const stored = readFrameSize(file);
  if (!stored) throw new Error("Not a JPEG");

  const gainMap = findSecondImage(file) as Uint8Array<ArrayBuffer> | null;
  const metadata = gainMap && readGainMapMetadata(gainMap);
  if (!gainMap || !metadata) throw new Error("No usable gain map");
  if (metadata.alternateHeadroom <= metadata.baseHeadroom) {
    throw new Error("The gain map does not brighten the photo");
  }
  if (!metadata.useBaseColorSpace) {
    throw new Error("The gain map applies in another color space");
  }

  const colorSpace = readColorSpace(file);
  if (!colorSpace) throw new Error("Unsupported color profile");

  const orientation = takeOrientation(file);
  takeOrientation(gainMap);
  const { width, height } = stored;
  return {
    photo: file.subarray(0, gainMap.byteOffset - file.byteOffset),
    gainMap,
    metadata,
    colorSpace,
    orientation,
    size: isSideways(orientation) ? { width: height, height: width } : stored,
  };
};
