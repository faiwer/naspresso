import { describe, expect, it } from "vitest";

import { getChangedFields } from "./object";

describe("getChangedFields", () => {
  it("keeps only the fields with a new value", () => {
    const prev = { name: "Bob", email: "bob@example.com" };
    expect(getChangedFields(prev, { ...prev, email: "" })).toEqual({
      email: "",
    });
    expect(getChangedFields(prev, { ...prev })).toEqual({});
  });
});
