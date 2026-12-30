import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StorageFile } from "../../../api/storage.io";
import { shouldUseHdrCanvas } from "./shouldUseHdrCanvas";

const browser = vi.hoisted(() => ({ IS_ANDROID: true }));
vi.mock("../../../core/helpers/browser", () => browser);

describe("shouldUseHdrCanvas", () => {
  beforeEach(() => {
    browser.IS_ANDROID = true;
    vi.stubGlobal("OffscreenCanvas", vi.fn());
    vi.stubGlobal("navigator", { gpu: {} });
    stubMedia(["(pointer: coarse)", "(dynamic-range: high)"]);
  });

  it("accepts only large JPEGs with a gain map", () => {
    expect(shouldUseHdrCanvas(photo())).toBe(true);

    expect(shouldUseHdrCanvas(photo({ width: 4000, height: 3000 }))).toBe(
      false,
    );
    expect(shouldUseHdrCanvas(photo({ hdr: "none" }))).toBe(false);
    expect(shouldUseHdrCanvas({ ...photo(), mime: "image/avif" })).toBe(false);
  });

  it("needs an Android phone with an HDR display and WebGPU", () => {
    stubMedia(["(pointer: coarse)"]);
    expect(shouldUseHdrCanvas(photo())).toBe(false);
    stubMedia(["(dynamic-range: high)"]);
    expect(shouldUseHdrCanvas(photo())).toBe(false);
    stubMedia(["(pointer: coarse)", "(dynamic-range: high)"]);

    // Plain HTTP pages have no WebGPU.
    vi.stubGlobal("navigator", {});
    expect(shouldUseHdrCanvas(photo())).toBe(false);
    vi.stubGlobal("navigator", { gpu: {} });

    browser.IS_ANDROID = false;
    expect(shouldUseHdrCanvas(photo())).toBe(false);
  });
});

const stubMedia = (matching: string[]) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matching.includes(query),
  }));

const photo = (
  image: Partial<NonNullable<StorageFile["image"]>> = {},
): StorageFile => ({
  kind: "file",
  name: "photo.jpg",
  originalName: null,
  location: "/",
  size: 1000,
  mime: "image/jpeg",
  createdAt: null,
  modifiedAt: 0,
  hasPreview: false,
  image: {
    width: 4590,
    height: 8160,
    hdr: "gain_map",
    animated: false,
    geo: "none",
    takenAt: null,
    ...image,
  },
});
