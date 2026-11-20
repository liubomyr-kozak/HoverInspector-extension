import {
  GifCueKind,
  GifCueStyle,
  GifMessage,
  GifFrameKind,
  GifRecordingMode,
  type GifFinishResult,
  type GifFrameRequest,
  type GifFrameResult,
  type GifIndicatorRequest,
  type GifIndicatorResult,
  type GifOkResult,
  type GifPoint,
  type GifSessionRequest,
  type GifStartRequest,
  type GifStatusRequest,
  type GifStatusResult,
  type GifViewport,
} from "./types";

/** Session ids are made by the content script; this shape keeps odd values out of storage keys */
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** Sanity limits: a viewport or point beyond these is not a real page */
const MAX_COORDINATE = 100000;
const MAX_DEVICE_PIXEL_RATIO = 16;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isEnumValue = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);

export const isSessionId = (value: unknown): value is string => typeof value === "string" && SESSION_ID.test(value);

const isPoint = (value: unknown): value is GifPoint =>
  isRecord(value) &&
  isFiniteNumber(value.x) &&
  isFiniteNumber(value.y) &&
  Math.abs(value.x) <= MAX_COORDINATE &&
  Math.abs(value.y) <= MAX_COORDINATE;

const isViewport = (value: unknown): value is GifViewport =>
  isRecord(value) &&
  isFiniteNumber(value.width) &&
  isFiniteNumber(value.height) &&
  value.width > 0 &&
  value.height > 0 &&
  value.width <= MAX_COORDINATE &&
  value.height <= MAX_COORDINATE;

const MODES = Object.values(GifRecordingMode);
const FRAME_KINDS = Object.values(GifFrameKind);
const CUE_KINDS = Object.values(GifCueKind);
const STYLES = Object.values(GifCueStyle);

/** A folder path is only kept, never used by the extension: the MCP server checks and writes it */
const MAX_DIR_LENGTH = 4096;

export function parseStartRequest(data: unknown): GifStartRequest | null {
  if (!isRecord(data) || !isSessionId(data.sessionId) || !isEnumValue(MODES, data.mode)) return null;
  const dir = data.agentGifDir;
  if (dir !== undefined && !(typeof dir === "string" && dir.length > 0 && dir.length <= MAX_DIR_LENGTH)) return null;
  if (data.style !== undefined && !isEnumValue(STYLES, data.style)) return null;
  return {
    sessionId: data.sessionId,
    mode: data.mode,
    ...(dir ? { agentGifDir: dir } : {}),
    ...(data.style ? { style: data.style } : {}),
  };
}

export function parseSessionRequest(data: unknown): GifSessionRequest | null {
  if (!isRecord(data) || !isSessionId(data.sessionId)) return null;
  return { sessionId: data.sessionId };
}

export function parseIndicatorRequest(data: unknown): GifIndicatorRequest | null {
  if (!isRecord(data) || typeof data.on !== "boolean") return null;
  if (data.sessionId !== undefined && !isSessionId(data.sessionId)) return null;
  return { on: data.on, ...(data.sessionId ? { sessionId: data.sessionId } : {}) };
}

export function parseStatusRequest(data: unknown): GifStatusRequest | null {
  if (!isRecord(data) || !isEnumValue(MODES, data.mode)) return null;
  return { mode: data.mode };
}

export function parseFrameRequest(data: unknown): GifFrameRequest | null {
  if (!isRecord(data) || !isSessionId(data.sessionId)) return null;
  if (!isEnumValue(FRAME_KINDS, data.kind)) return null;
  const cueKind = data.cueKind === null ? null : isEnumValue(CUE_KINDS, data.cueKind) ? data.cueKind : undefined;
  const point = data.point === null ? null : isPoint(data.point) ? data.point : undefined;
  if (cueKind === undefined || point === undefined) return null;
  if (!isViewport(data.viewport)) return null;
  if (!isFiniteNumber(data.devicePixelRatio) || data.devicePixelRatio <= 0 || data.devicePixelRatio > MAX_DEVICE_PIXEL_RATIO) {
    return null;
  }
  // Frames of an action are about a point; the initial frame and the timer's frames are not
  const pointless = data.kind === GifFrameKind.INITIAL || data.kind === GifFrameKind.TICK;
  if (!pointless && point === null) return null;
  return {
    sessionId: data.sessionId,
    kind: data.kind,
    cueKind,
    point,
    viewport: data.viewport,
    devicePixelRatio: data.devicePixelRatio,
  };
}

/** A runtime message of the GIF recording protocol: `{ type, data }` with a known type */
export interface GifEnvelope {
  type: GifMessage;
  data: unknown;
}

const MESSAGE_TYPES = Object.values(GifMessage);

/** Null for anything that is not ours, so the background leaves other extension messages alone */
export function parseGifEnvelope(message: unknown): GifEnvelope | null {
  if (!isRecord(message) || !isEnumValue(MESSAGE_TYPES, message.type)) return null;
  return { type: message.type, data: message.data };
}

/** Answers come from our own background, but a missing or odd answer (worker restarting) must not break the caller */
export function parseOkResult(value: unknown): GifOkResult {
  if (!isRecord(value) || typeof value.ok !== "boolean") return { ok: false, error: "no-answer" };
  return { ok: value.ok, error: typeof value.error === "string" ? value.error : undefined };
}

export function parseIndicatorResult(value: unknown): GifIndicatorResult {
  const ok = parseOkResult(value);
  return { ...ok, stopRequested: isRecord(value) && value.stopRequested === true };
}

export function parseFrameResult(value: unknown): GifFrameResult {
  const ok = parseOkResult(value);
  if (!isRecord(value)) return ok;
  return {
    ...ok,
    captured: value.captured === true,
    truncated: value.truncated === true,
    reason: typeof value.reason === "string" ? value.reason : undefined,
    tickMs: isFiniteNumber(value.tickMs) && value.tickMs > 0 ? value.tickMs : undefined,
  };
}

export function parseFinishResult(value: unknown): GifFinishResult {
  const ok = parseOkResult(value);
  if (!isRecord(value)) return ok;
  return {
    ...ok,
    base64: typeof value.base64 === "string" ? value.base64 : undefined,
    frameCount: isFiniteNumber(value.frameCount) ? value.frameCount : undefined,
    truncated: value.truncated === true,
    truncatedBy: value.truncatedBy === "frames" || value.truncatedBy === "size" ? value.truncatedBy : undefined,
    skipped: isFiniteNumber(value.skipped) ? value.skipped : undefined,
    failed: isFiniteNumber(value.failed) ? value.failed : undefined,
    agentGifDir: typeof value.agentGifDir === "string" ? value.agentGifDir : undefined,
    thinned: value.thinned === true,
  };
}

export function parseStatusResult(value: unknown): GifStatusResult {
  if (!isRecord(value) || value.active !== true || !isSessionId(value.sessionId)) return { active: false };
  return { active: true, sessionId: value.sessionId };
}

/** What to tell the user when no GIF came out; the codes are the background's error strings */
export function gifFailureMessage(error: string | undefined): string {
  switch (error) {
    case "tab-in-background":
      return "No frames were captured: the tab was in the background. Keep it in front, or turn on Settings → Record GIFs in background tabs";
    case "capture-failed":
      return "No frames were captured: the browser refused the screenshots. Try again";
    case "no-frames":
      return "No frames were captured, so there is no GIF";
    case "too-large":
      return "The GIF is too large to save. Record a shorter run";
    case "unknown-session":
      return "The GIF recording was lost, so there is no GIF";
    case "encode-failed":
      return "The GIF could not be built";
    default:
      return "The GIF could not be saved";
  }
}

/** The note for a GIF that ended early because of a limit; null when it is complete */
export function gifTruncationNote(truncatedBy: string | undefined): string | null {
  if (truncatedBy === "frames") return "GIF stopped at 300 frames";
  if (truncatedBy === "size") return "GIF stopped: the recording got too large";
  return null;
}

/** The note for a GIF with gaps: frames skipped because the tab was in the background, or screenshots that failed */
export function gifGapsNote(skipped: number | undefined, failed: number | undefined): string | null {
  if (skipped && skipped > 0) return "Some frames are missing: the tab was in the background";
  if (failed && failed > 0) return "Some frames are missing: the browser refused some screenshots";
  return null;
}
