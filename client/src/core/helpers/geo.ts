import type { GeoPoint } from "../../api/storage.io";

/** A Google Maps link with a pin at the point. */
export const getGoogleMapsUrl = ({ lat, lng }: GeoPoint): string =>
  `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/**
 * The flag emoji and localized name of a two-letter country code, or `null`
 * if the browser doesn't know it.
 */
export const formatCountry = (code: string): FormattedCountry | null => {
  if (!/^[A-Z]{2}$/.test(code)) return null;

  const name = regionNames.of(code);
  if (!name) return null;

  const flag = String.fromCodePoint(
    ...Array.from(code, (letter) => letter.charCodeAt(0) + FLAG_LETTER_OFFSET),
  );
  return { flag, name };
};

type FormattedCountry = {
  flag: string;
  name: string;
};

const regionNames = new Intl.DisplayNames(undefined, {
  type: "region",
  fallback: "none",
});

/** From an ASCII letter to its regional indicator. A pair of those is a flag. */
const FLAG_LETTER_OFFSET = 0x1f1e6 - "A".charCodeAt(0);
