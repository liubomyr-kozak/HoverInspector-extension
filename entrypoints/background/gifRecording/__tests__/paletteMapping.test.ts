import { describe, expect, it } from "vitest";
import { createPaletteMapper, hexToRgb, withReservedColors } from "../paletteMapping";

const toRgba = (...colors: number[][]) => new Uint8ClampedArray(colors.flatMap(([r, g, b]) => [r, g, b, 255]));

describe("createPaletteMapper", () => {
  const palette = [
    [10, 18, 48],
    [240, 240, 240],
    [12, 18, 48],
  ];

  it("picks the exact colour when the palette holds it", () => {
    const map = createPaletteMapper();
    expect(Array.from(map(toRgba([12, 18, 48], [10, 18, 48]), palette))).toEqual([2, 0]);
  });

  it("separates colours that a 565 key would merge", () => {
    // 10 and 12 differ only in the lowest bits of red, which a 5-bit key drops
    const map = createPaletteMapper();
    expect(Array.from(map(toRgba([10, 18, 48], [12, 18, 48]), palette))).toEqual([0, 2]);
  });

  it("maps a colour that is not in the palette to the nearest entry", () => {
    const map = createPaletteMapper();
    expect(Array.from(map(toRgba([230, 235, 238]), palette))).toEqual([1]);
  });

  it("does not leak the lookup between frames with different palettes", () => {
    const map = createPaletteMapper();
    expect(Array.from(map(toRgba([0, 0, 0]), [[0, 0, 0], [255, 255, 255]]))).toEqual([0]);
    expect(Array.from(map(toRgba([0, 0, 0]), [[255, 255, 255], [1, 1, 1]]))).toEqual([1]);
  });
});

describe("hexToRgb and withReservedColors", () => {
  it("reads a hex colour", () => {
    expect(hexToRgb("#2563eb")).toEqual([37, 99, 235]);
  });

  it("keeps the quantized palette and appends the reserved colours", () => {
    expect(withReservedColors([[1, 2, 3]], ["#ffffff"])).toEqual([[1, 2, 3], [255, 255, 255]]);
  });
});
