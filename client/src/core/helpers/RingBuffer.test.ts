import { describe, expect, it } from "vitest";

import { RingBuffer } from "./RingBuffer";

describe("RingBuffer", () => {
  it.each([0, -1, 1.5, NaN, Infinity])("rejects capacity %s", (capacity) => {
    expect(() => new RingBuffer(capacity)).toThrow(RangeError);
  });

  it("returns null on an empty buffer and accepts items after draining", () => {
    const buffer = new RingBuffer<number>(2);
    expect(buffer.first()).toBeNull();
    expect(buffer.last()).toBeNull();
    expect(buffer.shift()).toBeNull();
    expect(buffer.size).toBe(0);

    buffer.push(0);
    expect(buffer.shift()).toBe(0);
    expect(buffer.size).toBe(0);

    buffer.push(1);
    expect(buffer.first()).toBe(1);
    expect(buffer.last()).toBe(1);
    expect(buffer.size).toBe(1);
  });

  it("keeps the newest items in insertion order across multiple wraps", () => {
    const buffer = new RingBuffer<number>(3);
    for (let i = 1; i <= 8; i++) {
      buffer.push(i);
    }
    expect(buffer.size).toBe(3);
    expect(buffer.first()).toBe(6);
    expect(buffer.last()).toBe(8);

    expect(buffer.shift()).toBe(6);
    expect(buffer.size).toBe(2);
    buffer.push(9);
    expect(buffer.shift()).toBe(7);
    expect(buffer.shift()).toBe(8);
    expect(buffer.shift()).toBe(9);
    expect(buffer.shift()).toBeNull();
  });

  it("replaces the only item when capacity is one", () => {
    const buffer = new RingBuffer<string>(1);
    buffer.push("old");
    buffer.push("new");
    expect(buffer.size).toBe(1);
    expect(buffer.first()).toBe("new");
    expect(buffer.last()).toBe("new");
    expect(buffer.shift()).toBe("new");
    expect(buffer.first()).toBeNull();
    expect(buffer.last()).toBeNull();
  });
});
