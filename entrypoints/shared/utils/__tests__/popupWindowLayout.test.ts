import { describe, expect, it } from "vitest";

import {
  fitPopupRectIntoWindow,
  POPUP_STAGGER,
  resolvePopupRect,
  sanitizePopupRects,
} from "@entrypoints/shared/utils/popupWindowLayout";

const FALLBACK = { x: 16, y: 40, width: 440, height: 560 };

describe("resolvePopupRect", () => {
  it("uses the tool's own saved window when there is one", () => {
    const own = { x: 300, y: 120, width: 360, height: 400 };
    expect(resolvePopupRect({ picker: own }, FALLBACK, "picker", 1)).toBe(own);
  });

  it("falls back to the shared position for the first window without an entry", () => {
    expect(resolvePopupRect({}, FALLBACK, "inspector", 0)).toBe(FALLBACK);
    expect(resolvePopupRect(undefined, FALLBACK, "inspector")).toBe(FALLBACK);
  });

  it("offsets later windows without an entry so they do not cover the first", () => {
    expect(resolvePopupRect({}, FALLBACK, "picker", 1)).toEqual({
      ...FALLBACK,
      x: FALLBACK.x + POPUP_STAGGER.x,
      y: FALLBACK.y + POPUP_STAGGER.y,
    });
  });

  it("does not use another tool's entry", () => {
    const other = { x: 500, y: 10, width: 320, height: 300 };
    expect(resolvePopupRect({ inspector: other }, FALLBACK, "picker", 0)).toBe(FALLBACK);
  });
});

describe("sanitizePopupRects", () => {
  it("keeps complete rectangles and drops damaged entries", () => {
    const valid = { x: 1, y: 2, width: 320, height: 260 };
    expect(
      sanitizePopupRects({
        inspector: valid,
        picker: { x: 1, y: 2, width: 320 },
        ruler: { x: "1", y: 2, width: 320, height: 260 },
        automation: { x: NaN, y: 2, width: 320, height: 260 },
        other: null,
      }),
    ).toEqual({ inspector: valid });
  });

  it("returns an empty map for data from older versions or garbage", () => {
    expect(sanitizePopupRects(undefined)).toEqual({});
    expect(sanitizePopupRects("x")).toEqual({});
    expect(sanitizePopupRects([FALLBACK])).toEqual({});
  });
});

describe("fitPopupRectIntoWindow", () => {
  const windowSize = { width: 1000, height: 700 };

  it("returns null when the window already fits", () => {
    expect(fitPopupRectIntoWindow(FALLBACK, windowSize)).toBeNull();
  });

  it("pulls a window that overflows right and bottom back inside", () => {
    expect(fitPopupRectIntoWindow({ x: 900, y: 600, width: 440, height: 560 }, windowSize)).toEqual({
      x: 560,
      y: 140,
      width: 440,
      height: 560,
    });
  });

  it("moves a window at a negative position to the top left edge", () => {
    expect(fitPopupRectIntoWindow({ x: -20, y: -5, width: 440, height: 560 }, windowSize)).toEqual({
      x: 0,
      y: 0,
      width: 440,
      height: 560,
    });
  });
});
