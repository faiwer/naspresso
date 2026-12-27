import { APP2, readSegments, stripSegmentId } from "./segments";

/** The color spaces a canvas can show. */
export type ColorSpace = "srgb" | "display-p3";

/**
 * The color space of the photo's ICC profile, recognized by its primaries.
 * `null` for a profile a canvas has no equivalent of.
 */
export const readColorSpace = (jpeg: Uint8Array): ColorSpace | null => {
  const profile = readIccProfile(jpeg);
  // An untagged image is sRGB by convention.
  if (!profile) return "srgb";

  const primaries = readPrimaries(profile);
  return (
    colorSpaces.find((space) =>
      PRIMARIES[space].every(
        (value, i) => Math.abs(value - primaries[i]) < TOLERANCE,
      ),
    ) ?? null
  );
};

/** Joins the profile's chunks: a segment holds at most 64 KB. */
const readIccProfile = (jpeg: Uint8Array): Uint8Array | null => {
  const chunks: { sequence: number; data: Uint8Array }[] = [];
  for (const segment of readSegments(jpeg)) {
    const chunk = stripSegmentId(segment, APP2, ICC_ID);
    if (chunk) {
      chunks.push({ sequence: chunk[0], data: chunk.subarray(2) });
    }
  }
  if (chunks.length === 0) return null;

  chunks.sort((a, b) => a.sequence - b.sequence);
  const total = chunks.reduce((sum, { data }) => sum + data.length, 0);
  const profile = new Uint8Array(total);
  let at = 0;
  for (const { data } of chunks) {
    profile.set(data, at);
    at += data.length;
  }
  return profile;
};

/** X, Y and Z of red, green and blue. Shorter when the profile lacks them. */
const readPrimaries = (profile: Uint8Array): number[] => {
  if (profile.length < TAGS_AT + 4) return [];

  const view = new DataView(profile.buffer);
  const count = view.getUint32(TAGS_AT);
  const offsets = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const at = TAGS_AT + 4 + i * TAG_LENGTH;
    if (at + TAG_LENGTH > profile.length) break;
    offsets.set(view.getUint32(at), view.getUint32(at + 4));
  }

  return PRIMARY_TAGS.flatMap((tag) => {
    const at = offsets.get(tag);
    if (at == null || at + 20 > profile.length) return [];
    return [8, 12, 16].map((field) => view.getInt32(at + field) / 65536);
  });
};

const ICC_ID = "ICC_PROFILE\0";
/** The tag table follows the fixed-size profile header. */
const TAGS_AT = 128;
const TAG_LENGTH = 12;
/** `rXYZ`, `gXYZ` and `bXYZ`. */
const PRIMARY_TAGS = [0x7258595a, 0x6758595a, 0x6258595a];

const colorSpaces: ColorSpace[] = ["srgb", "display-p3"];

/** ICC profiles store primaries adapted to the D50 white point. */
const PRIMARIES: Record<ColorSpace, number[]> = {
  srgb: [
    0.4361, 0.2225, 0.0139, 0.3851, 0.7169, 0.0971, 0.1431, 0.0606, 0.7141,
  ],
  "display-p3": [
    0.5151, 0.2412, -0.0011, 0.292, 0.6922, 0.0419, 0.1571, 0.0666, 0.7841,
  ],
};
/** Profiles round the values differently. */
const TOLERANCE = 0.003;
