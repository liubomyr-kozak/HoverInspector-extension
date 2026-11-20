import { describe, expect, it } from "vitest";
import {
  AFTER_HOLD_MS,
  APPEAR_FRAMES,
  buildPlanSteps,
  FINAL_HOLD_MS,
  LABEL_HOLD_MS,
  MAX_GAP_MS,
  planGifTimeline,
  POINT_HOLD_MS,
  RING_FRAMES,
  TRAVEL_FRAMES,
  type PlanFrame,
  type PlanStep,
} from "../framePlan";
import { GifCueKind, GifCueStyle, GifFrameKind, GifRecordingMode } from "../types";

const frame = (kind: GifFrameKind, x?: number, cueKind: GifCueKind | null = GifCueKind.CLICK): PlanFrame => ({
  kind,
  cueKind: x === undefined ? null : cueKind,
  point: x === undefined ? null : { x, y: 50 },
});

describe("buildPlanSteps (scenario)", () => {
  it("pairs a before frame with the after frame of the same point", () => {
    const steps = buildPlanSteps(
      [frame(GifFrameKind.BEFORE, 10), frame(GifFrameKind.AFTER, 10), frame(GifFrameKind.BEFORE, 200), frame(GifFrameKind.AFTER, 200)],
      GifRecordingMode.SCENARIO,
    );
    expect(steps.map((s) => [s.baseFrame, s.afterFrame])).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  it("uses an after frame as its own base when the before frame was skipped", () => {
    const steps = buildPlanSteps(
      [frame(GifFrameKind.BEFORE, 10), frame(GifFrameKind.AFTER, 300)],
      GifRecordingMode.SCENARIO,
    );
    expect(steps).toHaveLength(2);
    expect(steps[0].afterFrame).toBeNull();
    expect(steps[1]).toMatchObject({ baseFrame: 1, afterFrame: null });
  });

  it("does not pair frames of different cue kinds", () => {
    const steps = buildPlanSteps(
      [frame(GifFrameKind.BEFORE, 10, GifCueKind.POINT), frame(GifFrameKind.AFTER, 10, GifCueKind.CLICK)],
      GifRecordingMode.SCENARIO,
    );
    expect(steps).toHaveLength(2);
  });
});

describe("buildPlanSteps (manual)", () => {
  it("makes the previous frame the base of each click and the click's own frame its result", () => {
    const steps = buildPlanSteps(
      [frame(GifFrameKind.INITIAL), frame(GifFrameKind.AFTER, 40), frame(GifFrameKind.AFTER, 90)],
      GifRecordingMode.MANUAL,
    );
    expect(steps.map((s) => [s.baseFrame, s.afterFrame])).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(steps[0].cueKind).toBe(GifCueKind.CLICK);
  });

  it("has no step before the first click", () => {
    expect(buildPlanSteps([frame(GifFrameKind.INITIAL)], GifRecordingMode.MANUAL)).toEqual([]);
  });
});

describe("planGifTimeline", () => {
  const click = (x: number, base: number, after: number | null): PlanStep => ({
    point: { x, y: 50 },
    cueKind: GifCueKind.CLICK,
    baseFrame: base,
    afterFrame: after,
  });
  /** Frames captured at these times (ms) */
  const timed = (...times: number[]) => times.map((capturedAt) => ({ capturedAt }));
  const total = (planned: { delayMs: number }[]) => planned.reduce((sum, f) => sum + f.delayMs, 0);

  it("is empty without frames", () => {
    expect(planGifTimeline([], [])).toEqual([]);
  });

  it("shows a recording without actions in real time, the last frame held", () => {
    const planned = planGifTimeline(timed(0, 600, 1300), []);
    expect(planned.map((f) => [f.frame, f.delayMs, f.cursor])).toEqual([
      [0, 600, null],
      [1, 700, null],
      [2, FINAL_HOLD_MS, null],
    ]);
  });

  it("caps a long gap (page loading) and falls back to a fixed hold for frames without a time", () => {
    expect(planGifTimeline(timed(0, 60_000), [])[0].delayMs).toBe(MAX_GAP_MS);
    expect(planGifTimeline([{}, {}], [])[0].delayMs).toBe(AFTER_HOLD_MS);
  });

  it("makes the first cursor appear at its point, then ring and label, on the action's base frame", () => {
    const planned = planGifTimeline(timed(0, 3000, 3600), [click(100, 0, 1)]);
    const appear = planned.slice(0, APPEAR_FRAMES);
    expect(appear.map((f) => f.cursor?.alpha)).toEqual([1 / 3, 2 / 3, 1]);
    expect(appear.every((f) => f.cursor?.point.x === 100 && f.frame === 0)).toBe(true);
    const rings = planned.filter((f) => f.ringProgress !== null);
    expect(rings).toHaveLength(RING_FRAMES);
    expect(rings.every((f) => f.label && f.frame === 0)).toBe(true);
    expect(planned.find((f) => f.label && f.ringProgress === null)?.delayMs).toBe(LABEL_HOLD_MS);
  });

  it("keeps the real time of a long base frame: the animation, then the rest of it", () => {
    const planned = planGifTimeline(timed(0, 3000, 3600), [click(100, 0, 1)]);
    expect(total(planned.filter((f) => f.frame === 0))).toBe(3000);
  });

  it("lets an animation run longer than a short gap instead of cutting it", () => {
    const planned = planGifTimeline(timed(0, 100), [click(100, 0, 1)]);
    expect(planned.filter((f) => f.frame === 0 && !f.label && f.ringProgress === null && f.cursor?.alpha === 1)).toHaveLength(1);
    expect(total(planned.filter((f) => f.frame === 0))).toBeGreaterThan(100);
  });

  it("rests the cursor where it acted for a moment, then takes it away", () => {
    const planned = planGifTimeline(timed(0, 2000, 2600, 3200, 3800), [click(100, 0, 1)]);
    const cursorAt = (frame: number) => planned.find((f) => f.frame === frame)?.cursor?.point.x ?? null;
    // Frame 0: 2000 ms, the animation and the rest of the time: the cursor rested 2000 - animation ms by its end
    expect([cursorAt(1), cursorAt(2), cursorAt(3), cursorAt(4)]).toEqual([100, null, null, null]);
    expect(planned[planned.length - 1].delayMs).toBe(FINAL_HOLD_MS);
  });

  it("lets the cursor appear again for an action after it went away", () => {
    const planned = planGifTimeline(timed(0, 5000, 10_000, 11_000), [click(100, 0, 1), click(500, 2, 3)]);
    expect(planned.filter((f) => f.frame === 2).slice(0, APPEAR_FRAMES).map((f) => f.cursor?.alpha)).toEqual([1 / 3, 2 / 3, 1]);
  });

  it("travels from the previous point to the next action, ending at its point", () => {
    const planned = planGifTimeline(timed(0, 1200, 1300, 2000), [click(100, 0, 1), click(500, 2, 3)]);
    const travel = planned.filter((f) => f.frame === 2).slice(0, TRAVEL_FRAMES);
    const xs = travel.map((f) => f.cursor?.point.x ?? 0);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(xs[0]).toBeGreaterThan(100);
    expect(xs[xs.length - 1]).toBe(500);
  });

  it("does not show a ring or label for a pointer-only action", () => {
    const planned = planGifTimeline(timed(0, 2000), [{ point: { x: 5, y: 5 }, cueKind: GifCueKind.POINT, baseFrame: 0, afterFrame: 1 }]);
    expect(planned.some((f) => f.ringProgress !== null || f.label)).toBe(false);
    expect(planned.find((f) => f.cursor)?.delayMs).toBeLessThanOrEqual(POINT_HOLD_MS);
  });

  it("video style: a click is only a ripple at its point, no cursor, no label, the real time kept", () => {
    const planned = planGifTimeline(timed(0, 2000, 2600), [click(100, 0, 1)], GifCueStyle.VIDEO);
    expect(planned.some((f) => f.label)).toBe(false);
    expect(planned.every((f) => !f.cursor || f.cursor.alpha === 0)).toBe(true);
    const ripple = planned.filter((f) => f.ringProgress !== null);
    expect(ripple).toHaveLength(RING_FRAMES);
    expect(ripple.every((f) => f.cursor?.point.x === 100)).toBe(true);
    expect(total(planned.filter((f) => f.frame === 0))).toBe(2000);
  });

  it("video style: a pointer-only action draws nothing", () => {
    const planned = planGifTimeline(timed(0, 2000), [{ point: { x: 5, y: 5 }, cueKind: GifCueKind.POINT, baseFrame: 0, afterFrame: 1 }], GifCueStyle.VIDEO);
    expect(planned.map((f) => f.cursor)).toEqual([null, null]);
  });
});
