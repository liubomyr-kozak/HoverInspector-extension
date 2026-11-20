import { describe, expect, it } from "vitest";
import { tokens } from "@entrypoints/shared/styles/tokens";
import { CLICK_LABEL_BACKGROUND, CLICK_LABEL_COLOR, WATERMARK_OPACITY, WATERMARK_SIZE } from "../visual";

const channel = (hex: string, offset: number) => {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
};
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

describe("replay cue visuals", () => {
  it("keeps the label text above the AA contrast limit", () => {
    expect(CLICK_LABEL_BACKGROUND).toBe(tokens.color.primary);
    expect(contrast(CLICK_LABEL_BACKGROUND, CLICK_LABEL_COLOR)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the corner logo small and slightly transparent", () => {
    expect(WATERMARK_SIZE).toBeLessThanOrEqual(18);
    expect(WATERMARK_OPACITY).toBeGreaterThan(0.8);
    expect(WATERMARK_OPACITY).toBeLessThan(1);
  });
});
