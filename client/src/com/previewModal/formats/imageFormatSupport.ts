import heicFixture from "./probe-hdr.heic?url&inline";

/** Starts the registered probes once per page and shares their result. */
export const getUnsupportedImageMimes = (): Promise<ReadonlySet<string>> =>
  (formatCheck ??= probeImageFormats(fixtures));

/** Returns the MIME types whose fixtures fail to decode as browser images. */
export const probeImageFormats = async (
  fixtures: Record<string, string>,
): Promise<ReadonlySet<string>> => {
  const results = await Promise.all(
    Object.entries(fixtures).map(async ([mime, src]) => {
      try {
        const image = new Image();
        image.src = src;
        await image.decode();
        return null;
      } catch {
        return mime;
      }
    }),
  );
  return new Set(results.filter((mime) => mime != null));
};

const fixtures = {
  "image/heic": heicFixture,
};

let formatCheck: Promise<ReadonlySet<string>> | null = null;
