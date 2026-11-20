import { describe, expect, it } from "vitest";
import {
  easeInOut,
  getFrameScale,
  getLabelPosition,
  getOutputSize,
  getOverlayScale,
  getRingStyle,
  GIF_MAX_WIDTH,
  lerpPoint,
} from "../geometry";
import { CLICK_LABEL_OFFSET } from "../visual";

describe("easeInOut", () => {
  it("starts at 0, ends at 1 and is slow at both ends", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(0.1)).toBeLessThan(0.1);
    expect(easeInOut(0.9)).toBeGreaterThan(0.9);
  });

  it("clamps its input", () => {
    expect(easeInOut(-3)).toBe(0);
    expect(easeInOut(7)).toBe(1);
  });
});

describe("lerpPoint", () => {
  it("interpolates between two points", () => {
    expect(lerpPoint({ x: 0, y: 10 }, { x: 100, y: 30 }, 0.5)).toEqual({ x: 50, y: 20 });
  });
});

describe("getFrameScale", () => {
  it("covers the device pixel ratio: a 2x screenshot has two pixels per CSS pixel", () => {
    expect(getFrameScale(2880, 1440)).toBe(2);
  });

  it("is 1 for an unknown viewport", () => {
    expect(getFrameScale(800, 0)).toBe(1);
  });
});

describe("getOutputSize", () => {
  it("keeps the capture size, so a 2x capture is not resampled", () => {
    expect(getOutputSize(2880, 1800)).toEqual({ width: 2880, height: 1800 });
  });

  it("caps very wide captures and keeps the aspect ratio", () => {
    expect(getOutputSize(5760, 3600)).toEqual({ width: GIF_MAX_WIDTH, height: 1800 });
  });

  it("never enlarges a small capture", () => {
    expect(getOutputSize(600, 400)).toEqual({ width: 600, height: 400 });
  });
});

describe("getLabelPosition", () => {
  const label = { width: 60, height: 20 };
  const viewport = { width: 1000, height: 800 };

  it("puts the label right of and below the cursor tip", () => {
    expect(getLabelPosition({ x: 100, y: 100 }, label, viewport)).toEqual({
      x: 100 + CLICK_LABEL_OFFSET.x,
      y: 100 + CLICK_LABEL_OFFSET.y,
    });
  });

  it("flips left and up at the right and bottom edges", () => {
    const position = getLabelPosition({ x: 990, y: 790 }, label, viewport);
    expect(position.x).toBe(990 - CLICK_LABEL_OFFSET.x - label.width);
    expect(position.y).toBe(790 - CLICK_LABEL_OFFSET.y - label.height);
  });

  it("scales the offset with the unit", () => {
    expect(getLabelPosition({ x: 10, y: 10 }, label, viewport, 2).x).toBe(10 + CLICK_LABEL_OFFSET.x * 2);
  });

  it("never leaves the top-left corner", () => {
    expect(getLabelPosition({ x: 2, y: 2 }, { width: 900, height: 700 }, { width: 800, height: 600 })).toEqual({ x: 0, y: 0 });
  });
});

describe("overlay", () => {
  it("does not shrink the cue below a readable size", () => {
    expect(getOverlayScale(0.3)).toBe(0.9);
    expect(getOverlayScale(1.4)).toBe(1.4);
  });

  it("grows the ring and fades it", () => {
    expect(getRingStyle(0.25).scale).toBeLessThan(getRingStyle(1).scale);
    expect(getRingStyle(0.25).alpha).toBeGreaterThan(getRingStyle(1).alpha);
    expect(getRingStyle(1).alpha).toBeGreaterThan(0);
  });
});
