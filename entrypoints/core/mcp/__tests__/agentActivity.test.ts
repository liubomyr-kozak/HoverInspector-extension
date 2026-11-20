import { describe, expect, it } from "vitest";

import { normalizeAgentActivity } from "../protocol";
import { BridgeMethod } from "../types";

describe("normalizeAgentActivity", () => {
  it("keeps a valid activity", () => {
    expect(normalizeAgentActivity({ method: BridgeMethod.RUN_STEPS, recordGif: true, at: 1000 })).toEqual({
      method: BridgeMethod.RUN_STEPS,
      recordGif: true,
      at: 1000,
    });
  });

  it.each([
    undefined,
    null,
    "run_steps",
    { method: "delete_everything", at: 1 },
    { method: BridgeMethod.STATUS },
    { method: BridgeMethod.STATUS, at: Number.NaN },
  ])("refuses %j", (raw) => {
    expect(normalizeAgentActivity(raw)).toBeNull();
  });

  it("treats anything but true as no GIF", () => {
    expect(normalizeAgentActivity({ method: BridgeMethod.RUN_SCENARIO, recordGif: "yes", at: 1 })?.recordGif).toBe(false);
  });
});
