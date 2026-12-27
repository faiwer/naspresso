/** Reads the entries of a TIFF directory, the format of EXIF and MPF blocks. */
export type TiffEntry = {
  tag: number;
  /** Offset of the entry's value field in the block. */
  valueAt: number;
};

export type Tiff = {
  view: DataView;
  littleEndian: boolean;
  /** The entries of the first directory. */
  entries: TiffEntry[];
};

/** `null` if the block is malformed. */
export const parseTiff = (block: Uint8Array): Tiff | null => {
  if (block.length < 8) return null;

  const view = new DataView(block.buffer, block.byteOffset, block.length);
  const littleEndian = view.getUint16(0) === LITTLE_ENDIAN;
  if (!littleEndian && view.getUint16(0) !== BIG_ENDIAN) return null;
  if (view.getUint16(2, littleEndian) !== MAGIC) return null;

  const directory = view.getUint32(4, littleEndian);
  if (directory + 2 > block.length) return null;
  const count = view.getUint16(directory, littleEndian);
  if (directory + 2 + count * ENTRY_LENGTH > block.length) return null;

  const entries = Array.from({ length: count }, (_, i) => {
    const at = directory + 2 + i * ENTRY_LENGTH;
    return { tag: view.getUint16(at, littleEndian), valueAt: at + 8 };
  });
  return { view, littleEndian, entries };
};

/** `II` and `MM`. */
const LITTLE_ENDIAN = 0x4949;
const BIG_ENDIAN = 0x4d4d;
const MAGIC = 42;
const ENTRY_LENGTH = 12;
