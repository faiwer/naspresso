import { describe, expect, it } from "vitest";

import { fittedSize } from "./fittedSize";

describe("fittedSize", () => {
  const viewport = { width: 800, height: 600, pixelRatio: 1.5 };

  it("uses physical 1:1 when the image already fits", () => {
    const { size, actualScale } = fittedSize(
      { width: 600, height: 450 },
      viewport,
    );
    expect(size).toEqual({ width: 400, height: 300 });
    expect(actualScale).toBe(1);
  });

  it("shrinks a wide image to the viewport width", () => {
    expect(fittedSize({ width: 2400, height: 1200 }, viewport)).toEqual({
      size: { width: 800, height: 400 },
      actualScale: 2,
    });
  });

  it("shrinks a vertical image to the viewport height", () => {
    expect(fittedSize({ width: 1350, height: 2700 }, viewport)).toEqual({
      size: { width: 300, height: 600 },
      actualScale: 3,
    });
  });
});
