import { describe, expect, it } from "vitest";
import { APPEAR_MS, getCuePoint, getTravelDuration, TRAVEL_MAX_MS, TRAVEL_MIN_MS } from "../replayCueGeometry";

const viewport = { width: 1000, height: 800 };

describe("getCuePoint", () => {
  it("points at the centre of an element that is fully on screen", () => {
    expect(getCuePoint({ left: 100, top: 200, right: 300, bottom: 240 }, viewport)).toEqual({ x: 200, y: 220 });
  });

  it("points at the centre of the visible part of an element that sticks out of the viewport", () => {
    expect(getCuePoint({ left: 900, top: 700, right: 1300, bottom: 1500 }, viewport)).toEqual({ x: 950, y: 750 });
    expect(getCuePoint({ left: -200, top: -400, right: 100, bottom: 100 }, viewport)).toEqual({ x: 50, y: 50 });
  });

  it("clamps an element that is completely outside to the nearest edge of the viewport", () => {
    expect(getCuePoint({ left: 100, top: 1200, right: 300, bottom: 1300 }, viewport)).toEqual({ x: 200, y: 800 });
    expect(getCuePoint({ left: -500, top: 100, right: -300, bottom: 140 }, viewport)).toEqual({ x: 0, y: 120 });
  });

  it("rounds to whole pixels", () => {
    expect(getCuePoint({ left: 10, top: 10, right: 21, bottom: 21 }, viewport)).toEqual({ x: 16, y: 16 });
  });
});

describe("getTravelDuration", () => {
  it("gives the first pointer a short appearance instead of a travel", () => {
    expect(getTravelDuration(null, { x: 10, y: 10 }, false)).toBe(APPEAR_MS);
  });

  it("does not wait when motion is reduced or the point did not change", () => {
    expect(getTravelDuration({ x: 0, y: 0 }, { x: 500, y: 500 }, true)).toBe(0);
    expect(getTravelDuration({ x: 100, y: 100 }, { x: 101, y: 100 }, false)).toBe(0);
  });

  it("stays between 250 and 350 ms and grows with the distance", () => {
    const near = getTravelDuration({ x: 0, y: 0 }, { x: 10, y: 0 }, false);
    const mid = getTravelDuration({ x: 0, y: 0 }, { x: 500, y: 0 }, false);
    const far = getTravelDuration({ x: 0, y: 0 }, { x: 5000, y: 5000 }, false);
    expect(near).toBeGreaterThanOrEqual(TRAVEL_MIN_MS);
    expect(mid).toBeGreaterThan(near);
    expect(far).toBe(TRAVEL_MAX_MS);
  });
});
