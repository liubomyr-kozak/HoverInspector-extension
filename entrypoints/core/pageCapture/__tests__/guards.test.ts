import { describe, expect, it } from "vitest";

import { PAGE_CAPTURE_MAX_TEXT, PAGE_CAPTURE_MAX_URL } from "../constants";
import { parseCaptureReport, parseConsoleEntry, parseNetworkDetail, parseNetworkEntry } from "../guards";

const consoleEntry = { seq: 1, time: 1000, level: "error", source: "exception", text: "boom" };
const networkEntry = { seq: 1, time: 1000, kind: "fetch", method: "GET", url: "https://a.test/", status: 200, ok: true, durationMs: 12 };

describe("parseConsoleEntry", () => {
  it("accepts a well formed entry", () => {
    expect(parseConsoleEntry({ ...consoleEntry, stack: "at x", url: "https://a.test/a.js:1:2" })).toMatchObject(consoleEntry);
  });

  it.each([
    ["a missing text", { ...consoleEntry, text: undefined }],
    ["an unknown level", { ...consoleEntry, level: "fatal" }],
    ["an unknown source", { ...consoleEntry, source: "other" }],
    ["a zero seq", { ...consoleEntry, seq: 0 }],
    ["a fractional time", { ...consoleEntry, time: 1.5 }],
    ["an array", []],
    ["null", null],
  ])("rejects %s", (_name, value) => {
    expect(parseConsoleEntry(value)).toBeNull();
  });

  it("cuts texts a page made too long and drops fields of the wrong type", () => {
    const entry = parseConsoleEntry({ ...consoleEntry, text: "x".repeat(PAGE_CAPTURE_MAX_TEXT + 50), url: 7 });
    expect(entry?.text.length).toBe(PAGE_CAPTURE_MAX_TEXT);
    expect(entry?.url).toBeUndefined();
  });
});

describe("parseNetworkEntry", () => {
  it("accepts a response and a request without one", () => {
    expect(parseNetworkEntry(networkEntry)).toMatchObject(networkEntry);
    expect(parseNetworkEntry({ ...networkEntry, status: null, ok: false, error: "error" })).toMatchObject({ status: null, ok: false });
  });

  it.each([
    ["an unknown kind", { ...networkEntry, kind: "ws" }],
    ["a string status", { ...networkEntry, status: "200" }],
    ["a missing ok", { ...networkEntry, ok: undefined }],
    ["a negative duration", { ...networkEntry, durationMs: -1 }],
  ])("rejects %s", (_name, value) => {
    expect(parseNetworkEntry(value)).toBeNull();
  });

  it("cuts a long url", () => {
    expect(parseNetworkEntry({ ...networkEntry, url: `https://a.test/${"x".repeat(2000)}` })?.url.length).toBe(PAGE_CAPTURE_MAX_URL);
  });
});

describe("parseCaptureReport", () => {
  it("keeps valid entries and skips the faked ones", () => {
    const report = parseCaptureReport({ entries: [consoleEntry, { nope: true }], lastSeq: 4, missed: 1 }, parseConsoleEntry);
    expect(report?.entries).toHaveLength(1);
    expect(report).toMatchObject({ lastSeq: 4, missed: 1 });
  });

  it.each([
    ["no reader (null)", null],
    ["a string", "report"],
    ["no entries array", { lastSeq: 1, missed: 0 }],
    ["a bad lastSeq", { entries: [], lastSeq: -1, missed: 0 }],
    ["a bad missed", { entries: [], lastSeq: 1, missed: "0" }],
  ])("returns null for %s", (_name, value) => {
    expect(parseCaptureReport(value, parseConsoleEntry)).toBeNull();
  });
});

describe("network headers and bodies from the page", () => {
  it("keeps well formed headers and bodies and drops malformed ones", () => {
    const entry = parseNetworkEntry({
      ...networkEntry,
      requestHeaders: { accept: "json", bad: 5 },
      responseBody: { state: "done", text: "x".repeat(40_000), truncated: true, contentType: "application/json" },
      requestBody: { state: "exploded" },
    });
    expect(entry?.requestHeaders).toEqual({ accept: "json" });
    expect(entry?.responseBody?.text).toHaveLength(32_000);
    expect(entry).not.toHaveProperty("requestBody");
    expect(parseNetworkEntry(networkEntry)).not.toHaveProperty("responseBody");
  });

  it("reads the answer to a single-request read", () => {
    expect(parseNetworkDetail({ found: false })).toEqual({ found: false });
    expect(parseNetworkDetail({ found: true, entry: networkEntry, hasDetail: true })).toMatchObject({ found: true, hasDetail: true });
    expect(parseNetworkDetail({ found: true, entry: { seq: 0 } })).toBeNull();
    expect(parseNetworkDetail("x")).toBeNull();
  });
});
