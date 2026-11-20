import { describe, expect, it } from "vitest";
import { DRAFT_RUN_MARKER_MAX_AGE_MS, parseDraftRunMarker } from "../draftRunMarker";

const NOW = 1_700_000_000_000;
const marker = { sessionId: "abcd-1234-efgh", title: "My draft", startedAt: NOW - 5000 };

describe("parseDraftRunMarker", () => {
  it("accepts a recent, well-formed marker", () => {
    expect(parseDraftRunMarker(marker, NOW)).toEqual(marker);
  });

  it("keeps the folder of an AI agent's run, and drops a malformed one", () => {
    expect(parseDraftRunMarker({ ...marker, agentGifDir: "/evidence" }, NOW)).toEqual({ ...marker, agentGifDir: "/evidence" });
    expect(parseDraftRunMarker({ ...marker, agentGifDir: 3 }, NOW)).toEqual(marker);
  });

  it("rejects an abandoned run", () => {
    expect(parseDraftRunMarker({ ...marker, startedAt: NOW - DRAFT_RUN_MARKER_MAX_AGE_MS - 1 }, NOW)).toBeNull();
  });

  it("rejects malformed values", () => {
    for (const value of [null, "x", {}, { ...marker, sessionId: "../x" }, { ...marker, title: 3 }, { ...marker, startedAt: "now" }]) {
      expect(parseDraftRunMarker(value, NOW)).toBeNull();
    }
  });
});
