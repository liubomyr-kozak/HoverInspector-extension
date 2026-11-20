import { describe, expect, it } from "vitest";

import { createRingBuffer } from "../ringBuffer";

interface Item {
  seq: number;
  label: string;
}

const filled = (capacity: number, count: number) => {
  const buffer = createRingBuffer<Item>(capacity);
  for (let index = 1; index <= count; index += 1) buffer.push({ label: `item ${index}` });
  return buffer;
};

describe("createRingBuffer", () => {
  it("numbers entries from 1 and returns them oldest first", () => {
    const report = filled(10, 3).read(0, 10);
    expect(report.entries.map((entry) => entry.seq)).toEqual([1, 2, 3]);
    expect(report).toMatchObject({ lastSeq: 3, missed: 0 });
  });

  it("returns only what came after `since`", () => {
    const report = filled(10, 5).read(3, 10);
    expect(report.entries.map((entry) => entry.label)).toEqual(["item 4", "item 5"]);
    expect(report.missed).toBe(0);
  });

  it("counts entries pushed out of the buffer as missed", () => {
    const report = filled(3, 10).read(0, 10);
    expect(report.entries.map((entry) => entry.seq)).toEqual([8, 9, 10]);
    expect(report.missed).toBe(7);
  });

  it("does not count pushed-out entries the reader already had", () => {
    expect(filled(3, 10).read(7, 10).missed).toBe(0);
    expect(filled(3, 10).read(5, 10).missed).toBe(2);
  });

  it("keeps the newest entries when the limit cuts, and counts the cut ones as missed", () => {
    const report = filled(10, 6).read(0, 2);
    expect(report.entries.map((entry) => entry.seq)).toEqual([5, 6]);
    expect(report.missed).toBe(4);
  });

  it("applies the filter before the limit", () => {
    const even = (entry: Item) => entry.seq % 2 === 0;
    const report = filled(10, 6).read(0, 2, even);
    expect(report.entries.map((entry) => entry.seq)).toEqual([4, 6]);
    expect(report.missed).toBe(1);
  });

  it("returns nothing, and no crash, for a limit of 0 or an empty buffer", () => {
    expect(filled(10, 3).read(0, 0).entries).toEqual([]);
    expect(createRingBuffer<Item>(5).read(0, 5)).toEqual({ entries: [], lastSeq: 0, missed: 0 });
  });

  it("reads everything when `since` is beyond the newest seq (the page was reloaded)", () => {
    const report = filled(10, 3).read(50, 10);
    expect(report.entries.map((entry) => entry.seq)).toEqual([1, 2, 3]);
    expect(report.missed).toBe(0);
  });

  it("hands out copies the page cannot use to change the buffer", () => {
    const buffer = filled(10, 1);
    buffer.read(0, 1).entries[0].label = "changed";
    expect(buffer.read(0, 1).entries[0].label).toBe("item 1");
  });
});
