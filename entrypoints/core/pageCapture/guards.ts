import {
  PAGE_CAPTURE_MAX_BODY,
  PAGE_CAPTURE_MAX_ENTRIES,
  PAGE_CAPTURE_MAX_HEADER_VALUE,
  PAGE_CAPTURE_MAX_HEADERS,
  PAGE_CAPTURE_MAX_STACK,
  PAGE_CAPTURE_MAX_TEXT,
  PAGE_CAPTURE_MAX_URL,
} from "./constants";
import {
  BodyState,
  ConsoleLevel,
  ConsoleSource,
  NetworkKind,
  type CaptureReport,
  type CapturedBody,
  type ConsoleEntry,
  type DetailedNetworkEntry,
  type NetworkEntry,
} from "./types";

/**
 * The reader lives in the page, and a page can fake what it returns, so the background checks every
 * field again and cuts every text to its limit before an agent reads it.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

const isMember = <T extends string>(members: Record<string, T>, value: unknown): value is T =>
  typeof value === "string" && (Object.values(members) as string[]).includes(value);

const cut = (value: unknown, max: number): string | undefined =>
  typeof value === "string" ? value.slice(0, max) : undefined;

export function parseConsoleEntry(raw: unknown): ConsoleEntry | null {
  if (!isRecord(raw) || !isCount(raw.seq) || raw.seq < 1 || !isCount(raw.time)) return null;
  if (!isMember(ConsoleLevel, raw.level) || !isMember(ConsoleSource, raw.source)) return null;
  if (typeof raw.text !== "string") return null;
  return {
    seq: raw.seq,
    time: raw.time,
    level: raw.level,
    source: raw.source,
    text: raw.text.slice(0, PAGE_CAPTURE_MAX_TEXT),
    stack: cut(raw.stack, PAGE_CAPTURE_MAX_STACK),
    url: cut(raw.url, PAGE_CAPTURE_MAX_URL),
  };
}

function parseHeaders(raw: unknown): Record<string, string> | undefined {
  if (!isRecord(raw)) return undefined;
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw).slice(0, PAGE_CAPTURE_MAX_HEADERS)) {
    if (typeof value === "string") headers[name.slice(0, 100)] = value.slice(0, PAGE_CAPTURE_MAX_HEADER_VALUE);
  }
  return headers;
}

function parseBody(raw: unknown): CapturedBody | undefined {
  if (!isRecord(raw) || !isMember(BodyState, raw.state)) return undefined;
  return {
    state: raw.state,
    ...(typeof raw.text === "string" ? { text: raw.text.slice(0, PAGE_CAPTURE_MAX_BODY) } : {}),
    ...(raw.truncated === true ? { truncated: true } : {}),
    ...(typeof raw.contentType === "string" ? { contentType: raw.contentType.slice(0, 200) } : {}),
    ...(typeof raw.note === "string" ? { note: raw.note.slice(0, 300) } : {}),
  };
}

export function parseNetworkEntry(raw: unknown): DetailedNetworkEntry | null {
  if (!isRecord(raw) || !isCount(raw.seq) || raw.seq < 1 || !isCount(raw.time) || !isCount(raw.durationMs)) return null;
  if (!isMember(NetworkKind, raw.kind) || typeof raw.method !== "string" || typeof raw.url !== "string") return null;
  if (raw.status !== null && !isCount(raw.status)) return null;
  if (typeof raw.ok !== "boolean") return null;
  return {
    seq: raw.seq,
    time: raw.time,
    kind: raw.kind,
    method: raw.method.slice(0, 20),
    url: raw.url.slice(0, PAGE_CAPTURE_MAX_URL),
    status: raw.status,
    ok: raw.ok,
    durationMs: raw.durationMs,
    error: cut(raw.error, PAGE_CAPTURE_MAX_TEXT),
    // Present only when the agent asked for them
    ...withDefined({
      requestHeaders: parseHeaders(raw.requestHeaders),
      responseHeaders: parseHeaders(raw.responseHeaders),
      requestBody: parseBody(raw.requestBody),
      responseBody: parseBody(raw.responseBody),
    }),
  };
}

const withDefined = <T extends Record<string, unknown>>(fields: T): Partial<T> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>;

/** The page's answer to DETAIL: the request in full, or `found: false` */
export function parseNetworkDetail(raw: unknown): { found: false } | { found: true; entry: DetailedNetworkEntry; hasDetail: boolean } | null {
  if (!isRecord(raw)) return null;
  if (raw.found === false) return { found: false };
  const entry = parseNetworkEntry(raw.entry);
  return raw.found === true && entry ? { found: true, entry, hasDetail: raw.hasDetail === true } : null;
}

/** A report the reader returned, or null when it is not one (no reader in the page, or a fake) */
export function parseCaptureReport<T>(raw: unknown, parseEntry: (entry: unknown) => T | null): CaptureReport<T> | null {
  if (!isRecord(raw) || !Array.isArray(raw.entries) || !isCount(raw.lastSeq) || !isCount(raw.missed)) return null;
  const entries = raw.entries
    .slice(-PAGE_CAPTURE_MAX_ENTRIES)
    .map(parseEntry)
    .filter((entry): entry is T => entry !== null);
  return { entries, lastSeq: raw.lastSeq, missed: raw.missed };
}
