import { describe, expect, it } from "vitest";

import { parseGainMapJpeg } from "./parseGainMapJpeg";

describe("parseGainMapJpeg", () => {
  it("splits the file into the photo and its gain map", () => {
    const gainMap = jpeg([xmp('hdrgm:GainMapMax="2.5"')]);
    const file = gainMapJpeg([frame(400, 300)], gainMap);
    const parsed = parseGainMapJpeg(file);

    expect([...parsed.gainMap]).toEqual([...gainMap]);
    expect(parsed.photo.length + parsed.gainMap.length).toBe(file.length);
    expect(parsed.metadata.gainMapMax).toEqual([2.5, 2.5, 2.5]);
    expect(parsed.size).toEqual({ width: 400, height: 300 });
    expect(parsed.orientation).toBe(1);
  });

  it("prefers ISO metadata over XMP", () => {
    const iso = segment(APP2, [
      ...ascii("urn:iso:std:iso:ts:21496:-1\0"),
      0,
      0,
      0,
      0,
      0x40,
      ...[0, 1, 3, 1].flatMap(uint32),
      ...[0, 1, 3, 1, 1, 1, 1, 64, 1, 64].flatMap(uint32),
    ]);
    const gainMap = jpeg([xmp('hdrgm:GainMapMax="2.5"'), iso]);

    const { metadata } = parseGainMapJpeg(gainMapJpeg([frame(4, 3)], gainMap));
    expect(metadata.gainMapMax).toEqual([3, 3, 3]);
  });

  it("takes the rotation out of the file and reports the upright size", () => {
    const file = gainMapJpeg([exif(6), frame(400, 300)]);
    const parsed = parseGainMapJpeg(file);
    expect(parsed.orientation).toBe(6);
    expect(parsed.size).toEqual({ width: 300, height: 400 });

    // The browser would rotate the pixels again if the tag were still there.
    expect(parseGainMapJpeg(file).orientation).toBe(1);
  });

  it("recognizes the color profile by its primaries", () => {
    const parse = (primaries: number[]) =>
      parseGainMapJpeg(gainMapJpeg([icc(primaries), frame(4, 3)])).colorSpace;

    expect(parse(DISPLAY_P3)).toBe("display-p3");
    expect(parse(SRGB)).toBe("srgb");
    expect(parseGainMapJpeg(gainMapJpeg([frame(4, 3)])).colorSpace).toBe(
      "srgb",
    );
    expect(() => parse(ADOBE_RGB)).toThrow("color profile");
  });

  it("rejects files it can't draw", () => {
    const noIndex = jpeg([frame(4, 3)]);
    expect(() => parseGainMapJpeg(noIndex)).toThrow("gain map");

    const noMetadata = gainMapJpeg([frame(4, 3)], jpeg([]));
    expect(() => parseGainMapJpeg(noMetadata)).toThrow("gain map");

    const truncated = gainMapJpeg([frame(4, 3)]).slice(0, -1);
    expect(() => parseGainMapJpeg(truncated)).toThrow("gain map");

    const hdrBase = jpeg([xmp('hdrgm:BaseRenditionIsHDR="True"')]);
    expect(() => parseGainMapJpeg(gainMapJpeg([frame(4, 3)], hdrBase))).toThrow(
      "does not brighten",
    );
  });
});

const APP1 = 0xe1;
const APP2 = 0xe2;

const SRGB = [
  0.4361, 0.2225, 0.0139, 0.3851, 0.7169, 0.0971, 0.1431, 0.0606, 0.7141,
];
const DISPLAY_P3 = [
  0.5151, 0.2412, -0.0011, 0.292, 0.6922, 0.0419, 0.1571, 0.0666, 0.7841,
];
const ADOBE_RGB = [
  0.6097, 0.3111, 0.0195, 0.2053, 0.6257, 0.0609, 0.1492, 0.0632, 0.7446,
];

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
const uint16 = (value: number) => [(value >> 8) & 0xff, value & 0xff];
const uint32 = (value: number) => [...uint16(value >> 16), ...uint16(value)];

const segment = (marker: number, body: number[]) => [
  0xff,
  marker,
  ...uint16(body.length + 2),
  ...body,
];

const jpeg = (segments: number[][]) =>
  new Uint8Array([
    0xff,
    0xd8,
    ...segments.flat(),
    0xff,
    0xda,
    0,
    2,
    0xab,
    0xab,
    0xff,
    0xd9,
  ]);

const frame = (width: number, height: number) =>
  segment(0xc0, [8, ...uint16(height), ...uint16(width), 3]);

const xmp = (properties: string) =>
  segment(
    APP1,
    ascii(`http://ns.adobe.com/xap/1.0/\0hdrgm:Version="1.0" ${properties}`),
  );

/** A big-endian TIFF block with one directory entry. */
const tiff = (tag: number, type: number, count: number, value: number[]) => [
  ...ascii("MM\0*"),
  ...uint32(8),
  ...uint16(1),
  ...uint16(tag),
  ...uint16(type),
  ...uint32(count),
  ...value,
  ...uint32(0),
];

const exif = (orientation: number) =>
  segment(APP1, [
    ...ascii("Exif\0\0"),
    ...tiff(0x0112, 3, 1, [...uint16(orientation), 0, 0]),
  ]);

/** An index of the photo and a second image, `offset` bytes after itself. */
const mpf = (size: number, offset: number) =>
  segment(APP2, [
    ...ascii("MPF\0"),
    ...tiff(0xb002, 7, 32, uint32(26)),
    ...Array<number>(20).fill(0),
    ...uint32(size),
    ...uint32(offset),
    ...uint32(0),
  ]);

const icc = (primaries: number[]) => {
  const tags = ["rXYZ", "gXYZ", "bXYZ"];
  const dataAt = 128 + 4 + tags.length * 12;
  return segment(APP2, [
    ...ascii("ICC_PROFILE\0"),
    1,
    1,
    ...Array<number>(128).fill(0),
    ...uint32(tags.length),
    ...tags.flatMap((tag, i) => [
      ...ascii(tag),
      ...uint32(dataAt + i * 20),
      ...uint32(20),
    ]),
    ...tags.flatMap((_, i) => [
      ...ascii("XYZ \0\0\0\0"),
      ...primaries
        .slice(i * 3, i * 3 + 3)
        .flatMap((value) => uint32(Math.round(value * 65536))),
    ]),
  ]);
};

const gainMapJpeg = (
  segments: number[][],
  gainMap = jpeg([xmp('hdrgm:GainMapMax="1"')]),
) => {
  const photoLength = jpeg([mpf(0, 0), ...segments]).length;
  // The index follows the file's first marker, its own header and its name.
  const indexAt = 2 + 4 + 4;
  const photo = jpeg([mpf(gainMap.length, photoLength - indexAt), ...segments]);
  return new Uint8Array([...photo, ...gainMap]);
};
