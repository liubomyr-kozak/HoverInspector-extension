import { isReplayLanding, ReplaySession } from "./replaySession";
import { WatchEvent, WatchEventKind } from "./types";
import { sanitizeEvents } from "./utils/patterns";
import { CHUNK_SIZE, sanitizeValues } from "./watchLogStorage";

/**
 * Between the live watching capture script (started with every page) and the background: the capture asks
 * whether this tab is watched (live watching is on and Hover Inspector is switched on in the tab).
 */
export const LIVE_WATCH_CAPTURE_QUERY = "hiLiveWatchCaptureQuery";

/**
 * A page that is leaving before the background answered the query hands over the events it still holds in
 * memory, so a click on a link right after the page loaded is not lost with the page.
 */
export const LIVE_WATCH_CAPTURE_UNCONFIRMED = "hiLiveWatchCaptureUnconfirmed";

/** The capture script, registered with scripting.registerContentScripts while live watching is on */
export const LIVE_WATCH_CAPTURE_SCRIPT_ID = "hi-live-watch-capture";
export const LIVE_WATCH_CAPTURE_SCRIPT_FILE = "content-scripts/watch-capture.js";

export interface CaptureQuery {
  type: typeof LIVE_WATCH_CAPTURE_QUERY;
}

export interface CaptureAnswer {
  capture: boolean;
  /** The tab the capture runs in (content scripts can't know it) */
  tabId: number | null;
}

export function isCaptureQuery(message: unknown): message is CaptureQuery {
  return !!message && typeof message === "object" && (message as { type?: unknown }).type === LIVE_WATCH_CAPTURE_QUERY;
}

export function isCaptureAnswer(message: unknown): message is CaptureAnswer {
  if (!message || typeof message !== "object") return false;
  const answer = message as { capture?: unknown; tabId?: unknown };
  return typeof answer.capture === "boolean" && (answer.tabId === null || typeof answer.tabId === "number");
}

export interface UnconfirmedEventsMessage {
  type: typeof LIVE_WATCH_CAPTURE_UNCONFIRMED;
  events: WatchEvent[];
  /** The text typed in the events' fields, by event id */
  values: Record<string, string>;
}

/** Shape check only: the events are cleaned with sanitizeUnconfirmed before they are written */
export function isUnconfirmedEventsMessage(message: unknown): message is UnconfirmedEventsMessage {
  if (!message || typeof message !== "object") return false;
  const candidate = message as { type?: unknown; events?: unknown; values?: unknown };
  return candidate.type === LIVE_WATCH_CAPTURE_UNCONFIRMED && Array.isArray(candidate.events);
}

/**
 * The events of an unconfirmed page that may be written: well-formed, at most one chunk, from the sender's
 * own origin (a page must not write events for another site), and without the page load that a log replay
 * opened (the same rule the confirmed path applies).
 */
export function sanitizeUnconfirmed(
  message: UnconfirmedEventsMessage,
  senderOrigin: string | null,
  replay: ReplaySession | null,
  tabId: number,
): { events: WatchEvent[]; values: Record<string, string> } {
  const landed = isReplayLanding(replay, tabId);
  const events = sanitizeEvents(message.events.slice(0, CHUNK_SIZE)).filter(
    (event) => event.origin === senderOrigin && !(landed && event.kind === WatchEventKind.NAVIGATE),
  );
  const allValues = sanitizeValues(message.values);
  const values: Record<string, string> = {};
  events.forEach((event) => {
    if (event.id in allValues) values[event.id] = allValues[event.id];
  });
  return { events, values };
}
