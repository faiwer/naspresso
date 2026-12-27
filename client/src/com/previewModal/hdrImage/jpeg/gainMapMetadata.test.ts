import { describe, expect, it } from "vitest";

import { parseIsoMetadata } from "./isoMetadata";
import { parseXmpMetadata } from "./xmpMetadata";

describe("parseIsoMetadata", () => {
  it("reads a different mapping per channel", () => {
    const metadata = parseIsoMetadata(ISO);
    expect(metadata?.useBaseColorSpace).toBe(true);
    expect(metadata?.baseHeadroom).toBe(0);
    expect(metadata?.alternateHeadroom).toBeCloseTo(4, 3);
    expect(metadata?.gainMapMin[0]).toBe(-4);
    expect(metadata?.gainMapMax[0]).toBeCloseTo(3.979, 3);
    expect(metadata?.gainMapMax[2]).toBeCloseTo(-2.8665, 3);
    expect(metadata?.gamma[0]).toBeCloseTo(0.254, 3);
    expect(metadata?.gamma[1]).toBeCloseTo(2.918, 3);
    expect(metadata?.baseOffset[0]).toBe(1 / 64);
  });

  it("rejects truncated data and unknown versions", () => {
    expect(parseIsoMetadata(ISO.subarray(0, -1))).toBeNull();

    const newer = ISO.slice();
    newer[1] = 1;
    expect(parseIsoMetadata(newer)).toBeNull();
  });
});

describe("parseXmpMetadata", () => {
  it("reads attributes, elements and per-channel lists", () => {
    const metadata = parseXmpMetadata(`
      <rdf:Description hdrgm:Version="1.0" hdrgm:HDRCapacityMax="1.33"
        hdrgm:OffsetSDR="0.1">
        <hdrgm:GainMapMax><rdf:Seq><rdf:li>1.69</rdf:li><rdf:li>1.67</rdf:li>
        <rdf:li>1.64</rdf:li></rdf:Seq></hdrgm:GainMapMax>
        <hdrgm:Gamma>1.5</hdrgm:Gamma></rdf:Description>`);
    expect(metadata).toEqual({
      useBaseColorSpace: true,
      baseHeadroom: 0,
      alternateHeadroom: 1.33,
      gainMapMin: [0, 0, 0],
      gainMapMax: [1.69, 1.67, 1.64],
      gamma: [1.5, 1.5, 1.5],
      baseOffset: [0.1, 0.1, 0.1],
      alternateOffset: [1 / 64, 1 / 64, 1 / 64],
    });
  });

  it("swaps the roles when the photo itself is the HDR version", () => {
    const metadata = parseXmpMetadata(
      `hdrgm:Version="1.0" hdrgm:BaseRenditionIsHDR="True"
       hdrgm:HDRCapacityMax="2" hdrgm:OffsetHDR="0.2"`,
    );
    expect(metadata?.baseHeadroom).toBe(2);
    expect(metadata?.alternateHeadroom).toBe(0);
    expect(metadata?.baseOffset[0]).toBe(0.2);
  });

  it("rejects missing and malformed properties", () => {
    expect(parseXmpMetadata('xmp:Rating="5"')).toBeNull();
    expect(
      parseXmpMetadata('hdrgm:Version="1.0" hdrgm:Gamma="oops"'),
    ).toBeNull();
    expect(
      parseXmpMetadata(
        `hdrgm:Version="1.0" <hdrgm:Gamma><rdf:li>1</rdf:li>
         <rdf:li>2</rdf:li></hdrgm:Gamma>`,
      ),
    ).toBeNull();
  });
});

/** The block of a real Camera Raw export. */
const ISO = Uint8Array.from(
  (
    "00000000c000000000000000010001fffc00008000" +
    "fffe0000000080000001fd510000800010447ab74000000001000000400000000100000040000000" +
    "fffe0000000080000001fd51000080000001758c0000800001000000400000000100000040000000" +
    "fffe000000008000fffe91160000800039e05f684000000001000000400000000100000040000000"
  ).match(/../g) ?? [],
  (byte) => parseInt(byte, 16),
);
