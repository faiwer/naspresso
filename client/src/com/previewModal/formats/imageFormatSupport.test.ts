import { expect, it, onTestFinished, vi } from "vitest";

import {
  getUnsupportedImageMimes,
  probeImageFormats,
} from "./imageFormatSupport";

it("probes registered formats concurrently and reports only failures", async () => {
  const supported = Promise.withResolvers<void>();
  const unsupported = Promise.withResolvers<void>();
  const decode = vi.fn(function (this: HTMLImageElement) {
    return this.src.endsWith("/supported")
      ? supported.promise
      : unsupported.promise;
  });
  stubImageDecode(decode);

  const check = probeImageFormats({
    "image/example-supported": "/supported",
    "image/example-unsupported": "/unsupported",
  });
  expect(decode).toHaveBeenCalledTimes(2);
  unsupported.reject(new DOMException("Unsupported image", "EncodingError"));
  supported.resolve();

  expect(await check).toEqual(new Set(["image/example-unsupported"]));
});

it("uses the bundled fixture and caches its check for the page", async () => {
  const decode = vi.fn(async function (this: HTMLImageElement) {
    expect(this.src).toMatch(/^data:image\/heic;base64,/);
  });
  stubImageDecode(decode);

  const check = getUnsupportedImageMimes();
  expect(getUnsupportedImageMimes()).toBe(check);
  expect(await check).toEqual(new Set());
  expect(getUnsupportedImageMimes()).toBe(check);
  expect(decode).toHaveBeenCalledOnce();
});

const stubImageDecode = (decode: HTMLImageElement["decode"]) => {
  const BrowserImage = Image;
  vi.stubGlobal(
    "Image",
    class extends BrowserImage {
      decode = decode;
    },
  );
  onTestFinished(() => void vi.unstubAllGlobals());
};
