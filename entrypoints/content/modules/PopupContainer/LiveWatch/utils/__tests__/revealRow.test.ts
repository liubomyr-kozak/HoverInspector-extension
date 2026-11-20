import { describe, expect, it } from "vitest";
import { revealScrollTop } from "../revealRow";

describe("revealScrollTop", () => {
  it("returns null when the whole row is already visible", () => {
    expect(revealScrollTop(100, 80, 50, 300)).toBeNull();
  });

  it("moves the row's top to the top edge when its header is above the view", () => {
    expect(revealScrollTop(40, 120, 90, 300)).toBe(40);
  });

  it("scrolls a row that fits and hangs below the edge so its bottom is visible, keeping the header", () => {
    const next = revealScrollTop(250, 100, 0, 300);
    expect(next).toBe(50);
    expect(next!).toBeLessThanOrEqual(250);
  });

  it("aligns the top of a row taller than the view so the header wins over the step list", () => {
    expect(revealScrollTop(250, 500, 0, 300)).toBe(250);
  });

  it("keeps the row's top below the sticky header covering the top of the view", () => {
    // The header covers 40px at the top of the view (content 30..70 at scrollTop 30): a row starting at content 50
    // is hidden under it, so the view must scroll to 10 to put the row's top right under the header
    expect(revealScrollTop(50, 120, 30, 300, 40)).toBe(10);
  });

  it("does not scroll a row whose top already clears the sticky header", () => {
    expect(revealScrollTop(80, 100, 30, 300, 40)).toBeNull();
  });

  it("aligns a tall row's top to the edge under the sticky header, not the view's top", () => {
    expect(revealScrollTop(250, 500, 0, 300, 40)).toBe(210);
  });
});
