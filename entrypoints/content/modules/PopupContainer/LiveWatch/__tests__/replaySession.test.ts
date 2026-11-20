import { describe, expect, it } from "vitest";
import { ScenarioStep, StepType } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/types";
import { GroupOutcomeKind } from "../types";
import {
  isOutcomeActive,
  isReplayFresh,
  newReplaySession,
  OUTCOME_MAX_AGE_MS,
  resumeIndex,
  sanitizeOutcome,
  sanitizeOutcomes,
  StoredOutcome,
  withOutcome,
  withoutOutcome,
} from "../replaySession";

const steps: ScenarioStep[] = [StepType.CLICK, StepType.CLICK, StepType.CLICK, StepType.CLICK].map((type, i) => ({
  type,
  xpath: `//*[@id="s${i}"]`,
}));
const rowIds = ["r0", "r1", "r2", "r3"];
const NOW = 5_000_000;

describe("newReplaySession", () => {
  it("starts at the first step by default", () => {
    expect(newReplaySession("a", steps, rowIds, 7, undefined, NOW)).toMatchObject({
      index: 0,
      started: false,
      tabId: 7,
    });
  });

  it("starts at the given step and keeps every step for the progress", () => {
    const session = newReplaySession("a", steps, rowIds, null, 2, NOW);
    expect(session.index).toBe(2);
    expect(session.steps).toHaveLength(4);
    expect(session.rowIds[session.index]).toBe("r2");
  });

  it("keeps a wrong start inside the steps", () => {
    expect(newReplaySession("a", steps, rowIds, null, -3, NOW).index).toBe(0);
    expect(newReplaySession("a", steps, rowIds, null, 99, NOW).index).toBe(3);
    expect(newReplaySession("a", steps, rowIds, null, Number.NaN, NOW).index).toBe(0);
  });

  it("goes on from the start step on the next page", () => {
    const session = newReplaySession("a", steps, rowIds, 7, 2, NOW);
    expect(isReplayFresh(session, NOW)).toBe(true);
    expect(resumeIndex(session, 7, NOW)).toBe(2);
    // The step was started and may have opened the page: the next one is due there
    expect(resumeIndex({ ...session, started: true }, 7, NOW)).toBe(3);
  });
});

describe("group outcome", () => {
  const done: StoredOutcome = { groupId: "g1", outcome: GroupOutcomeKind.DONE, finishedAt: NOW };

  it("is kept right after the replay and for half an hour", () => {
    expect(OUTCOME_MAX_AGE_MS).toBe(30 * 60 * 1000);
    expect(isOutcomeActive(done, NOW + 1000)).toBe(true);
    expect(isOutcomeActive(done, NOW + OUTCOME_MAX_AGE_MS)).toBe(true);
  });

  it("expires after half an hour", () => {
    expect(isOutcomeActive(done, NOW + OUTCOME_MAX_AGE_MS + 1)).toBe(false);
    expect(isOutcomeActive(null, NOW)).toBe(false);
  });

  it("keeps one outcome per group and drops it only when that group runs again", () => {
    const stopped: StoredOutcome = { groupId: "g2", outcome: GroupOutcomeKind.STOPPED, step: 1, finishedAt: NOW + 5 };
    const list = withOutcome(withOutcome([], done, NOW), stopped, NOW + 5);
    expect(list.map((item) => item.groupId)).toEqual(["g1", "g2"]);
    expect(withOutcome(list, { ...done, finishedAt: NOW + 9 }, NOW + 9).map((item) => item.groupId)).toEqual(["g2", "g1"]);
    expect(withoutOutcome(list, "g1")).toEqual([stopped]);
  });

  it("reads a list back, also the single outcome an older version kept, without the expired ones", () => {
    expect(sanitizeOutcomes([done, { ...done, groupId: "old", finishedAt: NOW - OUTCOME_MAX_AGE_MS - 1 }, "x"], NOW)).toEqual([done]);
    expect(sanitizeOutcomes(done, NOW)).toEqual([done]);
    expect(sanitizeOutcomes(undefined, NOW)).toEqual([]);
  });

  it("is read back from storage only when well formed", () => {
    const stopped = { groupId: "g2", outcome: "stopped", step: 2, reason: "No element", finishedAt: NOW };
    expect(sanitizeOutcome(stopped)).toEqual(stopped);
    expect(sanitizeOutcome(JSON.parse(JSON.stringify(done)))).toEqual(done);
    expect(sanitizeOutcome({ ...stopped, outcome: "paused" })).toBeNull();
    expect(sanitizeOutcome({ groupId: "g", outcome: "done" })).toBeNull();
    expect(sanitizeOutcome("done")).toBeNull();
  });
});
