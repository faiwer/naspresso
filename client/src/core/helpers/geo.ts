import type { GeoPoint } from "../../api/storage.io";

/** A Google Maps link with a pin at the point. */
export const getGoogleMapsUrl = ({ lat, lng }: GeoPoint): string =>
  `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
