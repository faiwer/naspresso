import type { GainMapMetadata, Rgb } from "./gainMapMetadata";

/**
 * Parses ISO 21496-1 binary metadata, as it follows the URN in an APP2 segment.
 * `null` if it's malformed or of a version we don't know.
 */
export const parseIsoMetadata = (data: Uint8Array): GainMapMetadata | null => {
  if (data.length < HEADER_LENGTH) return null;

  const view = new DataView(data.buffer, data.byteOffset, data.length);
  const minimumVersion = view.getUint16(0);
  const flags = view.getUint8(4);
  const channelCount = flags & MULTICHANNEL ? 3 : 1;
  if (
    minimumVersion !== 0 ||
    data.length < HEADER_LENGTH + channelCount * CHANNEL_LENGTH
  ) {
    return null;
  }

  /** The `field`-th fraction of every channel. */
  const channels = (field: number, signed: boolean): Rgb => {
    const read = (channel: number) => {
      const index = channelCount === 1 ? 0 : channel;
      const at = HEADER_LENGTH + index * CHANNEL_LENGTH + field * 8;
      return readFraction(view, at, signed);
    };
    return [read(0), read(1), read(2)];
  };

  const metadata: GainMapMetadata = {
    useBaseColorSpace: (flags & BASE_COLOR_SPACE) !== 0,
    baseHeadroom: readFraction(view, 5, false),
    alternateHeadroom: readFraction(view, 13, false),
    gainMapMin: channels(0, true),
    gainMapMax: channels(1, true),
    gamma: channels(2, false),
    baseOffset: channels(3, true),
    alternateOffset: channels(4, true),
  };
  // A zero denominator gives Infinity or NaN.
  return Object.values(metadata).flat().every(isFiniteOrFlag) ? metadata : null;
};

const readFraction = (view: DataView, at: number, signed: boolean) =>
  (signed ? view.getInt32(at) : view.getUint32(at)) / view.getUint32(at + 4);

const isFiniteOrFlag = (value: number | boolean) =>
  typeof value === "boolean" || Number.isFinite(value);

/** Two versions, the flags and two headrooms. */
const HEADER_LENGTH = 21;
/** Five fractions of 8 bytes. */
const CHANNEL_LENGTH = 40;
const MULTICHANNEL = 0x80;
const BASE_COLOR_SPACE = 0x40;
