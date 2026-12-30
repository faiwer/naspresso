import { describe, expect, it } from "vitest";

import type { StorageFile } from "../../api/storage.io";
import { pickPreviewSource } from "./pickPreviewSource";
import { asCssPixelSize } from "./pixels";
import { asDevicePixelRatio, asFitRelativeScale } from "./scales";

describe("pickPreviewSource", () => {
  it("uses the fitted long edge and the one-sided 15% threshold", () => {
    expect(pick(1024 * 1.15).edge).toBe(1024);
    expect(pick(1178).edge).toBe(1536);
    expect(pick(2000).edge).toBe(2048);
    expect(pick(2400).edge).toBe(2880);
    expect(pick(600, 2, 2).edge).toBe(2880);
  });

  it("selects the original when no preview is sufficient or it would not shrink", () => {
    expect(pick(3300).edge).toBe(2880);
    expect(pick(3840)).toEqual({
      edge: 4000,
      renderer: "img",
      url: "/api/storage/file/photo.jpg",
    });
    expect(pick(1800, 1, 1, { ...file, image: image(1800) }).edge).toBe(1800);
    expect(pick(400, 1, 1, { ...file, image: image(4000, true) }).edge).toBe(
      4000,
    );
  });

  it("uses the vault path for previews and asks for decoding on the original", () => {
    const sealed = { ...file, originalName: "photo.npe" };
    expect(pick(1000, 1, 1, sealed).url).toBe(
      "/api/media/preview/1024/photo.npe",
    );
    expect(pick(3840, 1, 1, sealed).url).toBe(
      "/api/storage/file/photo.npe?decode=true",
    );
  });

  it("uses the original at physical 1:1 even when a preview could be stretched", () => {
    const source = { ...file, image: image(1100) };
    expect(pick(1099, 1, 1, source).edge).toBe(1024);
    expect(pick(550, 2, 1, source).url).toBe("/api/storage/file/photo.jpg");
    expect(pick(550, 2, 2, source).edge).toBe(1100);
  });

  it("uses the original when fractional DPR rounds the 1:1 target down", () => {
    const source = { ...file, image: image(1101) };
    const cssWidth = 1101 * (1 / 1.3);
    expect(cssWidth * 1.3).toBeLessThan(1101);
    expect(pick(cssWidth, 1.3, 1, source).edge).toBe(1101);
  });

  it("uses a generated preview without overstating the edge of a small original", () => {
    const source = { ...file, image: image(800), originalName: "photo.npe" };
    expect(pick(800, 1, 1, source, false)).toEqual({
      edge: 800,
      renderer: "img",
      url: "/api/media/preview/1024/photo.npe",
    });
  });

  it("caps generated previews at the largest bucket when originals are disallowed", () => {
    expect(pick(1000, 1, 1, file, false).edge).toBe(1024);
    expect(pick(2000, 2, 1, file, false)).toEqual({
      edge: 2880,
      renderer: "img",
      url: "/api/media/preview/2880/photo.jpg",
    });
    expect(pick(1100, 1, 1, { ...file, image: image(1100) }, false).edge).toBe(
      1100,
    );
  });
});

const image = (width: number, animated = false): StorageFile["image"] => ({
  width,
  height: width / 2,
  hdr: "none",
  animated,
  geo: "none",
  takenAt: null,
});

const file: StorageFile = {
  kind: "file",
  name: "photo.jpg",
  originalName: null,
  location: "/",
  size: 1000,
  mime: "image/jpeg",
  createdAt: null,
  modifiedAt: 0,
  hasPreview: false,
  image: image(4000),
};

const pick = (
  width: number,
  pixelRatio = 1,
  zoom = 1,
  source = file,
  allowOriginal = true,
) =>
  pickPreviewSource({
    ...asCssPixelSize({ width, height: width / 2 }),
    pixelRatio: asDevicePixelRatio(pixelRatio),
    zoom: asFitRelativeScale(zoom),
    file: source,
    allowOriginal,
  });
