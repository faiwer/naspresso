import { parseIsoMetadata } from "./isoMetadata";
import { APP1, APP2, readSegments, stripSegmentId } from "./segments";
import { parseXmpMetadata } from "./xmpMetadata";

/** One value per color channel: red, green and blue. */
export type Rgb = [number, number, number];

/** How a gain map turns the photo into its brighter alternate version. */
export type GainMapMetadata = {
  /** Whether the map applies in the photo's own color space. */
  useBaseColorSpace: boolean;
  /** Log2 of the display headroom the photo itself is meant for. */
  baseHeadroom: number;
  /** Log2 of the display headroom the alternate version is meant for. */
  alternateHeadroom: number;
  /** Log2 of the gain. */
  gainMapMin: Rgb;
  gainMapMax: Rgb;
  gamma: Rgb;
  baseOffset: Rgb;
  alternateOffset: Rgb;
};

/** From the gain map's ISO 21496-1 block, which is exact, else from its XMP. */
export const readGainMapMetadata = (
  gainMap: Uint8Array,
): GainMapMetadata | null => {
  let xmp: Uint8Array | null = null;
  for (const segment of readSegments(gainMap)) {
    const iso = stripSegmentId(segment, APP2, ISO_ID);
    const metadata = iso && parseIsoMetadata(iso);
    if (metadata) return metadata;

    xmp ??= stripSegmentId(segment, APP1, XMP_ID);
  }
  return xmp && parseXmpMetadata(new TextDecoder().decode(xmp));
};

const ISO_ID = "urn:iso:std:iso:ts:21496:-1\0";
const XMP_ID = "http://ns.adobe.com/xap/1.0/\0";
