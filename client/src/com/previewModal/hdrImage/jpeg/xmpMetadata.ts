import type { GainMapMetadata, Rgb } from "./gainMapMetadata";

/**
 * Parses the `hdrgm:` properties of Adobe's gain map XMP, which Ultra HDR uses
 * too. `null` if they're missing or malformed.
 */
export const parseXmpMetadata = (xmp: string): GainMapMetadata | null => {
  if (!readValues(xmp, "Version")) return null;

  const gainMapMin = readRgb(xmp, "GainMapMin", 0);
  const gainMapMax = readRgb(xmp, "GainMapMax", 1);
  const gamma = readRgb(xmp, "Gamma", 1);
  const offsetSdr = readRgb(xmp, "OffsetSDR", 1 / 64);
  const offsetHdr = readRgb(xmp, "OffsetHDR", 1 / 64);
  const capacityMin = readRgb(xmp, "HDRCapacityMin", 0)?.[0];
  const capacityMax = readRgb(xmp, "HDRCapacityMax", 1)?.[0];
  if (
    !gainMapMin ||
    !gainMapMax ||
    !gamma ||
    !offsetSdr ||
    !offsetHdr ||
    capacityMin == null ||
    capacityMax == null
  ) {
    return null;
  }

  const baseIsHdr =
    readValues(xmp, "BaseRenditionIsHDR")?.[0].toLowerCase() === "true";
  return {
    useBaseColorSpace: true,
    baseHeadroom: baseIsHdr ? capacityMax : capacityMin,
    alternateHeadroom: baseIsHdr ? capacityMin : capacityMax,
    gainMapMin,
    gainMapMax,
    gamma,
    baseOffset: baseIsHdr ? offsetHdr : offsetSdr,
    alternateOffset: baseIsHdr ? offsetSdr : offsetHdr,
  };
};

/** One value per channel, or one for all of them. `null` if it's malformed. */
const readRgb = (xmp: string, name: string, fallback: number): Rgb | null => {
  const values = readValues(xmp, name)?.map((value) =>
    value.trim() === "" ? NaN : Number(value),
  ) ?? [fallback];
  if (!values.every(Number.isFinite)) return null;

  if (values.length === 1) return [values[0], values[0], values[0]];
  return values.length === 3 ? [values[0], values[1], values[2]] : null;
};

/**
 * A property's values, from either form it comes in: an attribute,
 * `hdrgm:Gamma="1.2"`, or an element, `<hdrgm:Gamma>1.2</hdrgm:Gamma>`, whose
 * per-channel values are `<rdf:li>` items.
 */
const readValues = (xmp: string, name: string): string[] | null => {
  const attribute = new RegExp(`hdrgm:${name}=(["'])(.*?)\\1`, "s").exec(xmp);
  if (attribute) return [attribute[2]];

  const element = new RegExp(`<hdrgm:${name}>(.*?)</hdrgm:${name}>`, "s").exec(
    xmp,
  );
  if (!element) return null;

  const items = [...element[1].matchAll(/<rdf:li>(.*?)<\/rdf:li>/gs)];
  return items.length > 0 ? items.map((item) => item[1]) : [element[1]];
};
