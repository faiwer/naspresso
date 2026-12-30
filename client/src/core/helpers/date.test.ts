import { describe, expect, it } from "vitest";

import { formatLocalDateTime, formatLockRemaining } from "./date";

describe("formatLocalDateTime", () => {
  it("shows the clock time as is, whatever the user's time zone", () => {
    // Clocks in many zones skip an hour on one of these nights.
    for (const day of ["2024-03-10", "2024-03-31"]) {
      expect(formatLocalDateTime(`${day}T02:34:00`)).toMatch(/2:34/);
    }
  });
});

describe("formatLockRemaining", () => {
  it("uses minutes until the last minute", () => {
    expect(formatLockRemaining(15 * 60 * 1000)).toBe("15 min");
    expect(formatLockRemaining(60 * 1000)).toBe("1 min");
    expect(formatLockRemaining(61 * 1000)).toBe("1 min");
  });

  it("uses seconds under a minute", () => {
    expect(formatLockRemaining(59 * 1000)).toBe("59 sec");
    expect(formatLockRemaining(0)).toBe("0 sec");
    expect(formatLockRemaining(-1000)).toBe("0 sec");
  });
});
