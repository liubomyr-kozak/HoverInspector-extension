import { describe, expect, it } from "vitest";
import {
  isSessionId,
  parseFrameRequest,
  parseIndicatorRequest,
  parseSessionRequest,
  parseStartRequest,
  parseStatusRequest,
} from "../messages";

const frame = {
  sessionId: "abcd-1234-efgh",
  kind: "before",
  cueKind: "click",
  point: { x: 10, y: 20 },
  viewport: { width: 1280, height: 720 },
  devicePixelRatio: 2,
};

describe("session ids", () => {
  it("accepts ids made of safe characters and rejects the rest", () => {
    expect(isSessionId("3f2b8a52-9c1e-4d7a-b6a0-0a1b2c3d4e5f")).toBe(true);
    expect(isSessionId("short")).toBe(false);
    expect(isSessionId("has space in it!")).toBe(false);
    expect(isSessionId("a".repeat(65))).toBe(false);
    expect(isSessionId(12345678)).toBe(false);
  });
});

describe("parseStartRequest", () => {
  it("accepts a known mode", () => {
    expect(parseStartRequest({ sessionId: "abcd-1234-efgh", mode: "manual" })).toEqual({ sessionId: "abcd-1234-efgh", mode: "manual" });
  });

  it("keeps the folder of an agent recording and rejects a malformed one", () => {
    expect(parseStartRequest({ sessionId: "abcd-1234-efgh", mode: "agent", agentGifDir: "/tmp/gifs" })).toEqual({
      sessionId: "abcd-1234-efgh",
      mode: "agent",
      agentGifDir: "/tmp/gifs",
    });
    expect(parseStartRequest({ sessionId: "abcd-1234-efgh", mode: "agent", agentGifDir: 5 })).toBeNull();
    expect(parseStartRequest({ sessionId: "abcd-1234-efgh", mode: "agent", style: "video" })).toMatchObject({ style: "video" });
    expect(parseStartRequest({ sessionId: "abcd-1234-efgh", mode: "agent", style: "cinema" })).toBeNull();
    expect(parseStartRequest({ sessionId: "abcd-1234-efgh", mode: "agent", agentGifDir: "x".repeat(5000) })).toBeNull();
  });

  it("rejects an unknown mode and non-objects", () => {
    expect(parseStartRequest({ sessionId: "abcd-1234-efgh", mode: "other" })).toBeNull();
    expect(parseStartRequest(null)).toBeNull();
    expect(parseStartRequest("x")).toBeNull();
  });
});

describe("parseSessionRequest / parseStatusRequest", () => {
  it("validates their fields", () => {
    expect(parseSessionRequest({ sessionId: "abcd-1234-efgh" })).toEqual({ sessionId: "abcd-1234-efgh" });
    expect(parseSessionRequest({})).toBeNull();
    expect(parseStatusRequest({ mode: "scenario" })).toEqual({ mode: "scenario" });
    expect(parseStatusRequest({ mode: 1 })).toBeNull();
  });
});

describe("parseFrameRequest", () => {
  it("accepts a well-formed frame", () => {
    expect(parseFrameRequest(frame)).toEqual(frame);
  });

  it("accepts an initial frame without a point", () => {
    expect(parseFrameRequest({ ...frame, kind: "initial", cueKind: null, point: null })).not.toBeNull();
  });

  it("accepts a timer frame without a point", () => {
    expect(parseFrameRequest({ ...frame, kind: "tick", cueKind: null, point: null })).toMatchObject({ kind: "tick", point: null });
  });

  it("requires a point for before and after frames", () => {
    expect(parseFrameRequest({ ...frame, point: null })).toBeNull();
  });

  it("rejects malformed or oversized values", () => {
    expect(parseFrameRequest({ ...frame, kind: "middle" })).toBeNull();
    expect(parseFrameRequest({ ...frame, cueKind: "tap" })).toBeNull();
    expect(parseFrameRequest({ ...frame, point: { x: "1", y: 2 } })).toBeNull();
    expect(parseFrameRequest({ ...frame, point: { x: 1e9, y: 2 } })).toBeNull();
    expect(parseFrameRequest({ ...frame, viewport: { width: 0, height: 10 } })).toBeNull();
    expect(parseFrameRequest({ ...frame, viewport: { width: Number.NaN, height: 10 } })).toBeNull();
    expect(parseFrameRequest({ ...frame, devicePixelRatio: 99 })).toBeNull();
    expect(parseFrameRequest({ ...frame, sessionId: "../../x" })).toBeNull();
  });

  it("drops fields it does not know", () => {
    expect(parseFrameRequest({ ...frame, extra: "x" })).not.toHaveProperty("extra");
  });
});

describe("parseIndicatorRequest", () => {
  it("keeps the session id when it is one", () => {
    expect(parseIndicatorRequest({ on: true, sessionId: "abcd-1234-efgh" })).toEqual({ on: true, sessionId: "abcd-1234-efgh" });
    expect(parseIndicatorRequest({ on: true, sessionId: "../../x" })).toBeNull();
    expect(parseIndicatorRequest({ on: true, sessionId: "a".repeat(200) })).toBeNull();
  });

  it("keeps only the boolean", () => {
    expect(parseIndicatorRequest({ on: true, text: "x".repeat(10000) })).toEqual({ on: true });
    expect(parseIndicatorRequest({ on: false })).toEqual({ on: false });
  });

  it("rejects anything that is not a boolean", () => {
    for (const bad of [null, undefined, "on", {}, { on: "true" }, { on: 1 }]) expect(parseIndicatorRequest(bad)).toBeNull();
  });
});
