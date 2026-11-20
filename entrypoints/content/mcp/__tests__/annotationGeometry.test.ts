import { describe, expect, it } from "vitest";

import {
  ARROW_REACH,
  arrowTail,
  BOX_OFFSET,
  boxAround,
  closestPointOn,
  formatSize,
  isInViewport,
  placeBoxLabel,
  placePointLabel,
  placeTailLabel,
} from "../annotationGeometry";

const viewport = { width: 400, height: 300 };
const label = { width: 100, height: 20 };

describe("annotation geometry", () => {
  it("draws the box just outside the element", () => {
    expect(boxAround({ x: 10, y: 20, width: 30, height: 40 })).toEqual({
      x: 10 - BOX_OFFSET,
      y: 20 - BOX_OFFSET,
      width: 30 + BOX_OFFSET * 2,
      height: 40 + BOX_OFFSET * 2,
    });
  });

  it("puts the label above the box when there is room", () => {
    expect(placeBoxLabel({ x: 50, y: 100, width: 80, height: 40 }, label, viewport)).toEqual({ x: 50, y: 76 });
  });

  it("puts the label below a box at the top of the viewport", () => {
    expect(placeBoxLabel({ x: 50, y: 5, width: 80, height: 40 }, label, viewport)).toEqual({ x: 50, y: 49 });
  });

  it("puts the label inside a box that fills the viewport", () => {
    expect(placeBoxLabel({ x: -3, y: -3, width: 406, height: 306 }, label, viewport)).toEqual({ x: 0, y: 4 });
  });

  it("keeps labels inside the viewport horizontally", () => {
    expect(placeBoxLabel({ x: 380, y: 100, width: 50, height: 40 }, label, viewport).x).toBe(300);
    expect(placePointLabel({ x: -20, y: 290 }, label, viewport)).toEqual({ x: 0, y: 280 });
  });

  it("ends an arrow on the edge of the box nearest to its tail", () => {
    const box = { x: 100, y: 100, width: 50, height: 20 };
    expect(closestPointOn(box, { x: 0, y: 0 })).toEqual({ x: 100, y: 100 });
    expect(closestPointOn(box, { x: 120, y: 300 })).toEqual({ x: 120, y: 120 });
  });

  it("starts an automatic arrow beside the box, on the roomier side, inside the viewport", () => {
    expect(arrowTail({ x: 50, y: 150, width: 40, height: 20 }, viewport)).toEqual({ x: 90 + ARROW_REACH, y: 150 - ARROW_REACH });
    expect(arrowTail({ x: 300, y: 10, width: 40, height: 20 }, viewport)).toEqual({ x: 300 - ARROW_REACH, y: 30 + ARROW_REACH });
    expect(arrowTail({ x: 0, y: 0, width: 400, height: 300 }, viewport)).toEqual({ x: 400, y: 0 });
  });

  it("puts the label at the tail, away from the tip", () => {
    expect(placeTailLabel({ x: 200, y: 100 }, { x: 250, y: 200 }, label, viewport)).toEqual({ x: 150, y: 76 });
    expect(placeTailLabel({ x: 200, y: 100 }, { x: 250, y: 20 }, label, viewport)).toEqual({ x: 150, y: 104 });
  });

  it("formats a size like DevTools", () => {
    expect(formatSize({ width: 320, height: 48.333333 })).toBe("320 × 48.33");
  });

  it("tells whether a rectangle is on screen", () => {
    expect(isInViewport({ x: 390, y: 10, width: 50, height: 10 }, viewport)).toBe(true);
    expect(isInViewport({ x: 10, y: 400, width: 50, height: 10 }, viewport)).toBe(false);
    expect(isInViewport({ x: 10, y: 10, width: 0, height: 0 }, viewport)).toBe(false);
  });
});
