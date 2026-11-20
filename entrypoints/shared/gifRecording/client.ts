import { HOVER_INSPECTOR_HOST_TAG, REPLAY_CUE_ATTRIBUTE, hideExtensionUi } from "./hiddenUi";
import { GIF_TICK_MS } from "./timing";
import { toast } from "react-toastify";
import { withTimeout } from "./timeout";
import { waitForPaint } from "./waitForPaint";
import {
  gifFailureMessage,
  parseFinishResult,
  parseFrameResult,
  parseIndicatorResult,
  parseOkResult,
  parseStatusResult,
} from "./messages";
import {
  GifCueKind,
  GifCueStyle,
  GifFrameKind,
  GifMessage,
  GifRecordingMode,
  type GifFinishResult,
  type GifFrameRequest,
  type GifFrameResult,
  type GifPoint,
  type GifTruncation,
} from "./types";

/**
 * Content-script side of GIF recording. It knows nothing about scenarios or clicks: any feature starts a
 * session, asks for frames and finishes it. The background owns the frames (see background/gifRecording/).
 */

export enum GifRecorderPhase {
  IDLE = "idle",
  RECORDING = "recording",
  /** The background is encoding the GIF */
  SAVING = "saving",
}

export interface GifRecorderState {
  phase: GifRecorderPhase;
  mode: GifRecordingMode | null;
  sessionId: string | null;
}

export interface FinishedGif {
  bytes: Uint8Array;
  /** The same GIF as base64, for handing it on as JSON (an AI agent's run) */
  base64: string;
  frameCount: number;
  truncated: boolean;
  truncatedBy?: GifTruncation;
  skipped?: number;
  failed?: number;
  /** Timer frames were thinned out to fit a long recording */
  thinned?: boolean;
  /** AGENT: the folder given at the start */
  agentGifDir?: string;
}

/**
 * A frame request that is not answered by then (the service worker died or hangs) counts as not captured, so
 * the extension's UI comes back and the run goes on. A normal capture takes about 0.6 s with the throttle.
 */
export const FRAME_TIMEOUT_MS = 4000;

/** The answer of the background to one message of the GIF protocol, still to be validated */
const sendToBackground = (type: GifMessage, data: unknown): Promise<unknown> => browser.runtime.sendMessage({ type, data });

const IDLE_STATE: GifRecorderState = { phase: GifRecorderPhase.IDLE, mode: null, sessionId: null };
let state: GifRecorderState = IDLE_STATE;
const listeners = new Set<() => void>();
// Captures run one at a time: each hides and restores the host
let captureQueue: Promise<unknown> = Promise.resolve();
/** Captures queued or running: the timer adds no frame while one is on its way */
let pendingCaptures = 0;

/**
 * The extension's UI is hidden once when a recording starts and stays hidden until it ends, so frames never
 * show it and it does not flicker per frame. Every way out of RECORDING goes through setState(IDLE), which
 * restores it; the watchdog covers a recording that was never ended.
 */
let heldUiRestore: (() => void) | null = null;
let watchdog: ReturnType<typeof setTimeout> | undefined;
/** A recording nobody ended for this long is dropped and the UI comes back */
export const UI_HOLD_LIMIT_MS = 20 * 60 * 1000;

function holdUiHidden() {
  if (heldUiRestore) return;
  // The replay cue stays: the user keeps seeing the pointer while recording (it is hidden only during a screenshot).
  // An AI agent's annotations stay too: they are part of what the GIF shows.
  heldUiRestore = hideExtensionUi({ keepReplayCue: true, keepAnnotations: true });
  watchdog = setTimeout(() => {
    console.warn("GIF recording: nobody ended the recording, restoring the UI");
    void cancelGifRecording();
  }, UI_HOLD_LIMIT_MS);
}

function releaseUi() {
  if (watchdog !== undefined) clearTimeout(watchdog);
  watchdog = undefined;
  heldUiRestore?.();
  heldUiRestore = null;
}

/** Whether the UI is hidden for the whole recording (see holdUiHidden) */
export const isUiHeldHidden = () => heldUiRestore !== null;

/**
 * The recording's timer: a frame every few hundred ms while it records, whatever happens on the page (waits,
 * text appearing, annotations, page loads), so the GIF is a recording of everything, not only of the clicks.
 * It runs in the page, where the extension's UI is known to be hidden: a page that just loaded adds frames only
 * once it took over the recording. The pause comes from the background, which slows it down for long recordings.
 */
let tickTimer: ReturnType<typeof setTimeout> | undefined;
let tickMs = GIF_TICK_MS;

/** While the live replay pointer is on screen, the frames of the step itself show the action */
const isReplayCueShown = () =>
  !!document.querySelector(HOVER_INSPECTOR_HOST_TAG)?.shadowRoot?.querySelector(`[${REPLAY_CUE_ATTRIBUTE}]`);

async function tick() {
  tickTimer = undefined;
  if (state.phase !== GifRecorderPhase.RECORDING) return;
  if (pendingCaptures === 0 && !isReplayCueShown()) {
    const result = await requestFrame({ kind: GifFrameKind.TICK, cueKind: null, point: null });
    if (result?.tickMs) tickMs = result.tickMs;
  }
  // Not when the recording ended meanwhile, or a new one already started its own timer
  if (state.phase === GifRecorderPhase.RECORDING && tickTimer === undefined) tickTimer = setTimeout(tick, tickMs);
}

function startTicker() {
  if (tickTimer !== undefined) return;
  tickMs = GIF_TICK_MS;
  // The first frame right away: the GIF starts where the recording starts
  tickTimer = setTimeout(tick, 0);
}

function stopTicker() {
  if (tickTimer !== undefined) clearTimeout(tickTimer);
  tickTimer = undefined;
}

/** The user's own recording was asked for and has not begun yet */
let startPending = false;

/** A report not answered by then counts as "no stop requested", so a page never hangs on it */
const INDICATOR_TIMEOUT_MS = 1000;

let stopHandler: (() => void) | null = null;
/** What to do when the background holds a stop request for the recording of this page. Returns the unsubscribe. */
export function onGifStopRequested(handler: () => void): () => void {
  stopHandler = handler;
  return () => {
    stopHandler = null;
  };
}

/**
 * Tells the background whether the toolbar icon of this tab shows "REC". The whole answer is sent each time (not a
 * change of it), so no order of events can leave the icon wrong. Best effort: Esc stops a recording without it.
 * Its answer says whether the user clicked Stop while no page could take it; the stop handler has then run by the
 * time this resolves, to true.
 */
export async function reportGifIndicator(): Promise<boolean> {
  const on = startPending || state.phase !== GifRecorderPhase.IDLE;
  const { sessionId } = state;
  try {
    const answer = parseIndicatorResult(
      await withTimeout(sendToBackground(GifMessage.INDICATOR, { on, ...(sessionId ? { sessionId } : {}) }), INDICATOR_TIMEOUT_MS, null),
    );
    if (!answer.stopRequested || state.sessionId !== sessionId || state.phase !== GifRecorderPhase.RECORDING) return false;
    stopHandler?.();
    return true;
  } catch (error) {
    console.warn("GIF recording: the toolbar icon could not be updated", error);
    return false;
  }
}

/**
 * Set when the user stops a scenario run's recording. The run checks it before each step, also one that is only
 * about to start: the stop flag of the step runner is reset when a run starts.
 */
let scenarioStopRequested = false;
export const noteGifStopRequested = () => {
  scenarioStopRequested = true;
};
export const isGifStopRequested = () => scenarioStopRequested;

/** The icon says "REC" from the moment the recording is asked for, so a click on it can call the start off */
export function setGifStartPending(pending: boolean) {
  startPending = pending;
  void reportGifIndicator();
}

function setState(next: GifRecorderState): Promise<boolean> {
  state = next;
  if (next.phase === GifRecorderPhase.RECORDING) startTicker();
  else stopTicker();
  if (next.phase === GifRecorderPhase.IDLE) {
    scenarioStopRequested = false;
    releaseUi();
  }
  const reported = reportGifIndicator();
  listeners.forEach((listener) => listener());
  return reported;
}

/** Why the last finish produced no file, as a message for the user (null after a successful one) */
let lastFailure: string | null = null;
export const getLastGifFailure = () => lastFailure;

/** For useSyncExternalStore: the snapshot is replaced only when something changed */
export const subscribeGifRecorder = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getGifRecorderState = () => state;

/** The cheap check every hook makes first: nothing is sent or measured unless a recording is on */
export const isGifRecordingActive = (mode?: GifRecordingMode) =>
  state.phase === GifRecorderPhase.RECORDING && (mode === undefined || state.mode === mode);

const newSessionId = () => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `s${Date.now()}${Math.random().toString(36).slice(2)}`);


export interface GifStartOptions {
  /** AGENT: the folder the MCP server writes the GIF into; the background keeps it with the session */
  agentGifDir?: string;
  /** How actions are drawn in the GIF; default POINTER */
  style?: GifCueStyle;
}

/** Starts a session in the background for this tab. Returns false when it could not start. */
export async function startGifRecording(mode: GifRecordingMode, options: GifStartOptions = {}): Promise<boolean> {
  if (state.phase !== GifRecorderPhase.IDLE) return false;
  const sessionId = newSessionId();
  try {
    const result = parseOkResult(
      await sendToBackground(GifMessage.START, {
        sessionId,
        mode,
        ...(options.agentGifDir ? { agentGifDir: options.agentGifDir } : {}),
        ...(options.style ? { style: options.style } : {}),
      }),
    );
    if (!result.ok) {
      console.warn("GIF recording could not start", result.error);
      return false;
    }
    setState({ phase: GifRecorderPhase.RECORDING, mode, sessionId });
    holdUiHidden();
    return true;
  } catch (error) {
    console.warn("GIF recording could not start", error);
    return false;
  }
}

/**
 * Continues a session after the page changed: the content script is new, the session lives in the background.
 * Resolves to true when the user had asked to stop it meanwhile (the stop handler has run by then).
 */
export function adoptGifRecording(sessionId: string, mode: GifRecordingMode): Promise<boolean> {
  const reported = setState({ phase: GifRecorderPhase.RECORDING, mode, sessionId });
  // The new page's UI is hidden at once, before the first frame of this page
  holdUiHidden();
  return reported;
}

/** The session this tab should continue after a page load, if the background has a manual one */
export async function findActiveSession(mode: GifRecordingMode): Promise<string | null> {
  try {
    const result = parseStatusResult(await sendToBackground(GifMessage.STATUS, { mode }));
    return result.active && result.sessionId ? result.sessionId : null;
  } catch {
    return null;
  }
}

export interface GifFrameCapture {
  kind: GifFrameKind;
  cueKind: GifCueKind | null;
  point: GifPoint | null;
}

/**
 * Asks the background for a screenshot of the visible tab with the extension's UI hidden. Never throws: a frame
 * that fails to capture must not break what the user is doing. Resolves to whether a frame was stored.
 */
export async function captureGifFrame(capture: GifFrameCapture): Promise<boolean> {
  const result = await requestFrame(capture);
  return result?.captured === true;
}

/** One frame request through the queue; null when nothing was asked (not recording) or no answer came */
function requestFrame(capture: GifFrameCapture): Promise<GifFrameResult | null> {
  const sessionId = state.sessionId;
  if (state.phase !== GifRecorderPhase.RECORDING || !sessionId) return Promise.resolve(null);
  pendingCaptures += 1;
  const run = async (): Promise<GifFrameResult | null> => {
    // Nothing of the extension may be in the frame except an AI agent's annotations: its UI, marked page nodes,
    // border outlines. The live cue is taken out by the background for the moment of the screenshot only (see
    // cueVisibility.ts).
    const restoreUi = hideExtensionUi({ keepReplayCue: true, keepAnnotations: true });
    try {
      // With the UI already hidden for the whole recording there is nothing to wait for
      if (!isUiHeldHidden()) await waitForPaint();
      const request: GifFrameRequest = {
        sessionId,
        kind: capture.kind,
        cueKind: capture.cueKind,
        point: capture.point,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        devicePixelRatio: window.devicePixelRatio || 1,
      };
      const answer = await withTimeout(sendToBackground(GifMessage.FRAME, request), FRAME_TIMEOUT_MS, null);
      if (answer === null) {
        console.warn("GIF frame request timed out");
        return null;
      }
      const result = parseFrameResult(answer);
      // Only a session that is gone (purged or finished elsewhere) ends the recording; a frame that failed to
      // capture does not, or one rate-limit error would silently end a whole run's recording
      if (!result.ok && (result.error === "unknown-session" || result.error === "wrong-tab") && state.sessionId === sessionId) {
        console.warn("GIF recording: the session is gone", result.error);
        lastFailure = gifFailureMessage("unknown-session");
        setState(IDLE_STATE);
        toast.error(lastFailure);
      } else if (!result.ok || !result.captured) {
        console.warn("GIF frame not captured", result.error ?? result.reason ?? "unknown");
      }
      return result;
    } catch (error) {
      console.warn("GIF frame could not be captured", error);
      return null;
    } finally {
      restoreUi();
      pendingCaptures -= 1;
    }
  };
  const result = captureQueue.then(run, run);
  captureQueue = result;
  return result;
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Ends the session and returns the encoded GIF, or null when there is nothing to save */
export async function finishGifRecording(): Promise<FinishedGif | null> {
  const sessionId = state.sessionId;
  lastFailure = null;
  if (state.phase !== GifRecorderPhase.RECORDING || !sessionId) return null;
  // Let a capture that is still in flight land before the frames are read
  await captureQueue.catch(() => undefined);
  setState({ ...state, phase: GifRecorderPhase.SAVING });
  // No frame is captured any more: the UI comes back, so the user sees that the GIF is being built (a long replay
  // takes a while) instead of a page where nothing seems to happen
  releaseUi();
  const progressToast = toast.loading("Building the GIF. A long replay takes a while.");
  try {
    const result: GifFinishResult = parseFinishResult(await sendToBackground(GifMessage.FINISH, { sessionId }));
    if (!result.ok || !result.base64) {
      console.warn("GIF recording produced no file", result.error);
      lastFailure = gifFailureMessage(result.error);
      return null;
    }
    lastFailure = null;
    return {
      bytes: decodeBase64(result.base64),
      base64: result.base64,
      frameCount: result.frameCount ?? 0,
      truncated: result.truncated === true,
      truncatedBy: result.truncatedBy,
      skipped: result.skipped,
      failed: result.failed,
      thinned: result.thinned === true,
      agentGifDir: result.agentGifDir,
    };
  } catch (error) {
    console.warn("GIF recording could not be finished", error);
    lastFailure = gifFailureMessage("no-answer");
    return null;
  } finally {
    toast.dismiss(progressToast);
    setState(IDLE_STATE);
  }
}

/** Drops the session and its frames */
export async function cancelGifRecording(): Promise<void> {
  const sessionId = state.sessionId;
  if (!sessionId) return;
  setState(IDLE_STATE);
  try {
    await sendToBackground(GifMessage.CANCEL, { sessionId });
  } catch (error) {
    console.warn("GIF recording could not be cancelled", error);
  }
}
