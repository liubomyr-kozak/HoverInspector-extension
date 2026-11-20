import { describe, expect, it } from "vitest";
import { isUnconfirmedEventsMessage, UnconfirmedEventsMessage, LIVE_WATCH_CAPTURE_UNCONFIRMED, sanitizeUnconfirmed } from "../captureProtocol";
import { sanitizeReplay } from "../replaySession";
import { NavigationKind, WatchEvent, WatchEventKind } from "../types";
import { CHUNK_SIZE } from "../watchLogStorage";

const NOW = 1_700_000_000_000;
const TAB = 7;
const ORIGIN = "https://a.test";

const event = (id: string, kind = WatchEventKind.CLICK, origin = ORIGIN): WatchEvent => ({ id, kind, xpath: "//a", label: id, origin, time: NOW });
const message = (events: WatchEvent[], values: Record<string, string> = {}): UnconfirmedEventsMessage => ({
  type: LIVE_WATCH_CAPTURE_UNCONFIRMED,
  events,
  values,
});

const landing = sanitizeReplay({ id: "r", steps: [], index: 0, started: true, tabId: TAB, updatedAt: Date.now() });

describe("unconfirmed events message", () => {
  it("accepts a valid message", () => {
    expect(isUnconfirmedEventsMessage(message([event("a")]))).toBe(true);
  });

  it("rejects a wrong type, a non-array and garbage", () => {
    expect(isUnconfirmedEventsMessage({ ...message([]), type: "other" })).toBe(false);
    expect(isUnconfirmedEventsMessage({ ...message([]), events: "nope" })).toBe(false);
    expect(isUnconfirmedEventsMessage(null)).toBe(false);
    expect(isUnconfirmedEventsMessage("text")).toBe(false);
  });

  it("drops malformed events and caps the list at one chunk", () => {
    const many = Array.from({ length: CHUNK_SIZE + 50 }, (_, i) => event(`e${i}`));
    const { events } = sanitizeUnconfirmed({ ...message(many), events: [...many, { id: 1 }, null] as unknown as WatchEvent[] }, ORIGIN, null, TAB);
    expect(events).toHaveLength(CHUNK_SIZE);
  });

  it("drops events of another origin", () => {
    const { events } = sanitizeUnconfirmed(message([event("a"), event("b", WatchEventKind.CLICK, "https://evil.test")]), ORIGIN, null, TAB);
    expect(events.map((e) => e.id)).toEqual(["a"]);
    expect(sanitizeUnconfirmed(message([event("a")]), null, null, TAB).events).toEqual([]);
  });

  it("drops the navigation that a replay opened and keeps the rest", () => {
    const nav = { ...event("n", WatchEventKind.NAVIGATE), navigation: NavigationKind.LOAD };
    const { events } = sanitizeUnconfirmed(message([nav, event("c")]), ORIGIN, landing, TAB);
    expect(events.map((e) => e.id)).toEqual(["c"]);
    expect(sanitizeUnconfirmed(message([nav, event("c")]), ORIGIN, null, TAB).events).toHaveLength(2);
  });

  it("keeps typed text only for kept events", () => {
    const { values } = sanitizeUnconfirmed(message([event("a")], { a: "hi", gone: "x" }), ORIGIN, null, TAB);
    expect(values).toEqual({ a: "hi" });
  });
});
