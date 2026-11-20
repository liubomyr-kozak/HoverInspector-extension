import { beforeEach, describe, expect, it, vi } from "vitest";
import { drawCue, type Context2D } from "../cueDrawing";

/** A 2D context that only records which drawing calls were made, in order */
function recordingContext() {
  const calls: string[] = [];
  const record = (name: string) => () => {
    calls.push(name);
  };
  const ctx = {
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    scale: record("scale"),
    beginPath: record("beginPath"),
    arc: record("ring"),
    stroke: (shape?: unknown) => calls.push(shape ? "cursor-stroke" : "ring-stroke"),
    fill: (shape?: unknown) => calls.push(shape ? "cursor-fill" : "fill"),
    roundRect: record("pill"),
    fillText: record("pill-text"),
    measureText: () => ({ width: 40 }),
  };
  return { calls, ctx: ctx as unknown as Context2D };
}

describe("drawCue", () => {
  beforeEach(() => {
    vi.stubGlobal("Path2D", class {});
  });

  const bounds = { width: 800, height: 500 };
  const cursor = { point: { x: 100, y: 100 }, alpha: 1 };

  it("draws the ring first, then the cursor over it, then the pill on top", () => {
    const { calls, ctx } = recordingContext();
    drawCue(ctx, { cursor, ringProgress: 0.5, label: true }, { x: 100, y: 100 }, 1, bounds);
    const ring = calls.indexOf("ring");
    const cursorFill = calls.indexOf("cursor-fill");
    const pill = calls.indexOf("pill");
    expect(ring).toBeGreaterThanOrEqual(0);
    expect(ring).toBeLessThan(calls.indexOf("cursor-stroke"));
    expect(calls.lastIndexOf("ring-stroke")).toBeLessThan(cursorFill);
    expect(cursorFill).toBeLessThan(pill);
  });

  it("draws only what the planned frame asks for", () => {
    const { calls, ctx } = recordingContext();
    drawCue(ctx, { cursor, ringProgress: null, label: false }, { x: 100, y: 100 }, 1, bounds);
    expect(calls).toContain("cursor-fill");
    expect(calls).not.toContain("ring");
    expect(calls).not.toContain("pill");
  });

  it("draws nothing without a cursor", () => {
    const { calls, ctx } = recordingContext();
    drawCue(ctx, { cursor: null, ringProgress: 0.5, label: true }, { x: 0, y: 0 }, 1, bounds);
    expect(calls).toEqual([]);
  });
});
