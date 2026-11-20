import { afterEach, describe, expect, it } from "vitest";
import { endInsetOf, HELPER_ICON_SIZE, helperIconPlacement, isFieldOnTop, visibleAreaOf } from "../helperIcon";

const viewport = { left: 0, top: 0, width: 1000, height: 800 };
const shape = (overrides: Partial<Parameters<typeof helperIconPlacement>[0]> = {}) => ({
  rect: { left: 100, top: 100, width: 300, height: 40 },
  clip: viewport,
  multiline: false,
  endInset: 0,
  ...overrides,
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("helperIconPlacement", () => {
  it("puts the icon inside the right end, centred in a single-line field", () => {
    expect(helperIconPlacement(shape())).toEqual({
      left: 400 - 4 - HELPER_ICON_SIZE,
      top: 110,
      size: HELPER_ICON_SIZE,
    });
  });

  it("keeps clear of the number spinner or a scrollbar", () => {
    expect(helperIconPlacement(shape({ endInset: 16 }))?.left).toBe(400 - 16 - 4 - HELPER_ICON_SIZE);
  });

  it("uses the top right corner of a multi-line field", () => {
    expect(
      helperIconPlacement(shape({ rect: { left: 100, top: 100, width: 300, height: 120 }, multiline: true }))?.top,
    ).toBe(104);
  });

  it("shrinks in a short field and gives up in a tiny one", () => {
    expect(helperIconPlacement(shape({ rect: { left: 0, top: 0, width: 200, height: 20 } }))?.size).toBe(16);
    expect(helperIconPlacement(shape({ rect: { left: 0, top: 0, width: 200, height: 12 } }))).toBeNull();
    expect(helperIconPlacement(shape({ rect: { left: 0, top: 0, width: 40, height: 32 } }))).toBeNull();
  });

  it("hides when the right end is scrolled or clipped out of sight", () => {
    expect(helperIconPlacement(shape({ clip: { left: 0, top: 0, width: 390, height: 800 } }))).toBeNull();
    expect(helperIconPlacement(shape({ clip: { left: 0, top: 120, width: 1000, height: 500 } }))).toBeNull();
  });
});

describe("endInsetOf", () => {
  it("leaves room for the controls the browser draws", () => {
    document.body.innerHTML =
      '<input type="number" /><input type="search" value="x" /><input type="search" /><input />';
    const [number, search, emptySearch, text] = Array.from(document.querySelectorAll("input"));
    expect(endInsetOf(number)).toBeGreaterThan(0);
    expect(endInsetOf(search)).toBeGreaterThan(0);
    expect(endInsetOf(emptySearch)).toBe(0);
    expect(endInsetOf(text)).toBe(0);
  });
});

describe("visibleAreaOf", () => {
  it("is the viewport for a field outside scroll containers", () => {
    document.body.innerHTML = "<div><input /></div>";
    expect(visibleAreaOf(document.querySelector("input")!)).toEqual({
      left: 0,
      top: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    });
  });

  it("is cut down by an ancestor that scrolls", () => {
    document.body.innerHTML = '<div style="overflow-y: auto"><input /></div>';
    // jsdom has no layout: give the scroll container a box
    document.querySelector("div")!.getBoundingClientRect = () => new DOMRect(10, 20, 100, 50);
    expect(visibleAreaOf(document.querySelector("input")!)).toEqual({ left: 10, top: 20, width: 100, height: 50 });
  });
});

describe("isFieldOnTop", () => {
  it("assumes the field is seen when the browser cannot tell", () => {
    document.body.innerHTML = "<input />";
    expect(isFieldOnTop(document.querySelector("input")!)).toBe(true);
  });
});
