import { describe, expect, it } from "vitest";

import { nullthrows } from "../../../core/helpers/nullthrows";
import { startInertia } from "./inertia";

describe("pan inertia", () => {
  const origin = { x: 0, y: 0 };
  const limit = { x: 2000, y: 2000 };

  it("ignores slow releases and caps speed without changing direction", () => {
    expect(startInertia(origin, { x: 0.06, y: 0.06 }, limit)).toBeNull();
    // Capping 20 px/ms at 10 halves both velocity components.
    const sample = nullthrows(startInertia(origin, { x: 12, y: -16 }, limit));
    const { pan } = sample(250);
    const travel = 250 * (1 - Math.exp(-1));
    expect(pan.x).toBeCloseTo(6 * travel);
    expect(pan.y).toBeCloseTo(-8 * travel);
    expect(sample(1800).done).toBe(true);
  });

  it.each([60, 120])("decays with elapsed time at %i Hz", (hz) => {
    const sample = nullthrows(startInertia(origin, { x: 1, y: 0 }, limit));
    for (let i = 1; i <= hz / 2; i++) {
      const elapsed = (i * 1000) / hz;
      expect(sample(elapsed).pan.x).toBeCloseTo(
        250 * (1 - Math.exp(-elapsed / 250)),
      );
    }
  });

  it.each([0, 20])("continues vertically after hitting x limit %i", (x) => {
    const sample = nullthrows(
      startInertia(origin, { x: -1, y: 1 }, { x, y: 100 }),
    );
    expect(sample(50).pan.x).toBeCloseTo(-x);
    expect(sample(50).done).toBe(false);
    expect(sample(100).pan.y).toBeGreaterThan(sample(50).pan.y);
    expect(sample(150).pan.y).toBe(100);
    expect(sample(150).done).toBe(true);
  });
});
