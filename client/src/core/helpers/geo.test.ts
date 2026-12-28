import { describe, expect, it } from "vitest";

import { formatCountry } from "./geo";

describe("formatCountry", () => {
  it("gives a flag and a name to known codes only", () => {
    // A territory has its own flag, separate from its country's.
    expect(formatCountry("PR")).toEqual({ flag: "🇵🇷", name: "Puerto Rico" });

    // `Intl.DisplayNames` throws on a malformed code, which must not break the
    // panel.
    for (const code of ["", "pr", "AU-NSW", "ZZZ"]) {
      expect(formatCountry(code)).toBeNull();
    }
  });
});
