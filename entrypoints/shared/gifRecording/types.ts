/** What a recording session is made of: a scenario run (cursor targets known) or the user's own clicks */
export enum GifRecordingMode {
  SCENARIO = "scenario",
  MANUAL = "manual",
  /** Started and stopped by an AI agent (start_gif_recording / stop_gif_recording): whatever happens in between */
  AGENT = "agent",
}

/**
 * Role of a captured frame.
 * INITIAL: the page when a manual recording starts (no point). BEFORE: the page just before a replayed step
 * acts (scenario runs). AFTER: the page right after the step (scenario) or right after the user's click (manual).
 * TICK: taken by the recording's timer, whatever happens on the page (no point), so the GIF shows everything.
 */
export enum GifFrameKind {
  INITIAL = "initial",
  BEFORE = "before",
  AFTER = "after",
  TICK = "tick",
}

/**
 * How actions look in the GIF. POINTER: the cursor travels to each action, clicks show a ring and a "Clicked"
 * label. VIDEO: like a screen recording, no cursor and no label, only a short ripple where a click lands.
 */
export enum GifCueStyle {
  POINTER = "pointer",
  VIDEO = "video",
}

/** CLICK draws the ring and the "Clicked" label; POINT only moves the cursor (hover, typing, select, key press) */
export enum GifCueKind {
  CLICK = "click",
  POINT = "point",
}

/** Names of the runtime messages between the content script and the background */
export enum GifMessage {
  START = "gifRecordingStart",
  FRAME = "gifRecordingFrame",
  FINISH = "gifRecordingFinish",
  CANCEL = "gifRecordingCancel",
  STATUS = "gifRecordingStatus",
  /** The content script says whether the toolbar icon of its tab shows "REC" */
  INDICATOR = "gifRecordingIndicator",
}

export interface GifPoint {
  x: number;
  y: number;
}

export interface GifViewport {
  width: number;
  height: number;
}

export interface GifStartRequest {
  sessionId: string;
  mode: GifRecordingMode;
  /** AGENT: the folder the MCP server writes the GIF into, kept with the session across page loads */
  agentGifDir?: string;
  /** Default POINTER */
  style?: GifCueStyle;
}

export interface GifFrameRequest {
  sessionId: string;
  kind: GifFrameKind;
  cueKind: GifCueKind | null;
  /** The cursor point in CSS pixels of the viewport; null for the initial frame */
  point: GifPoint | null;
  viewport: GifViewport;
  devicePixelRatio: number;
}

export interface GifSessionRequest {
  sessionId: string;
}

export interface GifStatusRequest {
  mode: GifRecordingMode;
}

export interface GifOkResult {
  ok: boolean;
  error?: string;
}

export interface GifFrameResult extends GifOkResult {
  /** False when the frame was skipped on purpose (tab in the background, frame limit) */
  captured?: boolean;
  /** The frame or size limit was reached: the GIF ends early */
  truncated?: boolean;
  /** Why a frame was skipped or failed, for the user and the logs */
  reason?: string;
  /** How long the timer waits before its next frame: longer once a long recording had to be thinned out */
  tickMs?: number;
}

export interface GifFinishResult extends GifOkResult {
  /** The GIF, base64 encoded: runtime messages carry JSON, and base64 is about 3x smaller than a number array */
  base64?: string;
  frameCount?: number;
  truncated?: boolean;
  /** Why the recording ended early: the frame limit or the size limit */
  truncatedBy?: GifTruncation;
  /** Frames that were skipped (tab in the background) or failed to capture: the GIF has gaps */
  skipped?: number;
  failed?: number;
  /** AGENT: the folder given when the recording started */
  agentGifDir?: string;
  /** Timer frames were dropped to keep a long recording within the frame limit: the GIF shows fewer frames per second */
  thinned?: boolean;
}

export type GifTruncation = "frames" | "size";

export interface GifStatusResult {
  active: boolean;
  sessionId?: string;
}

/** What the background stores per captured frame next to its image */
export interface GifStoredFrame extends Omit<GifFrameRequest, "sessionId"> {
  sequence: number;
  /** Frame image width in device pixels, to scale the CSS pixel point onto it */
  imageWidth: number;
  imageHeight: number;
  /** When the screenshot was taken (ms since epoch): the GIF shows each frame until the next one */
  capturedAt?: number;
}

/** How a start of the user's own recording ended */
export enum ManualStartResult {
  STARTED = "started",
  /** Called off before it began (Esc, the extension turned off): nothing to tell the user */
  CANCELLED = "cancelled",
  FAILED = "failed",
}

export interface GifIndicatorRequest {
  /** The tab records a GIF, is about to, or is still building it */
  on: boolean;
  /** The recording this page records, if it has begun */
  sessionId?: string;
}

/** The content script's answer to a toolbar click; handled: the click was a Stop, the extension stays on */
export interface GifStopAnswer {
  handled: boolean;
}

export interface GifIndicatorResult extends GifOkResult {
  /** The user asked to stop this recording while no page could take the click */
  stopRequested?: boolean;
}
