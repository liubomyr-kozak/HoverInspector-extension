import { toast } from "react-toastify";
import {
  adoptGifRecording,
  cancelGifRecording,
  captureGifFrame,
  findActiveSession,
  isGifRecordingActive,
  setGifStartPending,
  startGifRecording,
} from "./client";
import { HOVER_INSPECTOR_HOST_TAG } from "./hiddenUi";
import { GifCueKind, GifFrameKind, GifRecordingMode, ManualStartResult } from "./types";

/**
 * Manual recording: the user's real clicks on the page become the GIF. A passive capture-phase listener notes
 * each pointer-down point (it never blocks the page) and a frame is taken shortly after, once the page reacted.
 */

/** Time the page gets to react to the click before its "after" frame is taken */
export const AFTER_CLICK_DELAY_MS = 150;

let detachListeners: (() => void) | null = null;

function attachListeners() {
  if (detachListeners) return;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const onPointerDown = (event: PointerEvent) => {
    if (!event.isTrusted || event.button !== 0 || !isGifRecordingActive(GifRecordingMode.MANUAL)) return;
    // Clicks on Hover Inspector's own panel are not part of the page
    const host = document.querySelector(HOVER_INSPECTOR_HOST_TAG);
    if (host && event.composedPath().includes(host)) return;
    const point = { x: Math.round(event.clientX), y: Math.round(event.clientY) };
    const timer = setTimeout(() => {
      timers.delete(timer);
      void captureGifFrame({ kind: GifFrameKind.AFTER, cueKind: GifCueKind.CLICK, point });
    }, AFTER_CLICK_DELAY_MS);
    timers.add(timer);
  };
  // The page is going away: stop listening; the next page's content script re-attaches
  const onPageHide = () => detachManualListeners();

  document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
  window.addEventListener("pagehide", onPageHide);
  detachListeners = () => {
    document.removeEventListener("pointerdown", onPointerDown, { capture: true });
    window.removeEventListener("pagehide", onPageHide);
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
    detachListeners = null;
  };
}

/** Removes the listeners and pending timers without ending the session */
export function detachManualListeners() {
  detachListeners?.();
}

/** How long the "how to stop" hint shows before the extension's UI is hidden for the recording */
export const STOP_HINT_MS = 1200;
export const STOP_HINT_TEXT = "Press Esc or click the extension icon to stop and save the GIF";

/** The start that is still showing its hint or waiting for the background */
let pendingStart: AbortController | null = null;

export const isManualStartPending = () => pendingStart !== null;

/** Esc or turning the extension off before the recording began: nothing is recorded */
export function cancelPendingManualStart() {
  if (!pendingStart) return;
  pendingStart.abort();
  pendingStart = null;
  setGifStartPending(false);
}

/** Waits for the time given, or less when the signal aborts */
const delayUnlessAborted = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/**
 * Starts recording the user's clicks in this tab, beginning with a frame of the page as it is now. The
 * extension's UI is hidden for the whole recording, so the hint says how to stop (Esc, or the toolbar icon, which
 * shows "REC" meanwhile).
 * Until the recording has begun, cancelPendingManualStart calls it off.
 */
export async function startManualRecording(): Promise<ManualStartResult> {
  if (isGifRecordingActive() || pendingStart) return ManualStartResult.FAILED;
  const start = new AbortController();
  pendingStart = start;
  setGifStartPending(true);
  try {
    const hint = toast.info(STOP_HINT_TEXT, { autoClose: STOP_HINT_MS, hideProgressBar: true });
    start.signal.addEventListener("abort", () => toast.dismiss(hint));
    await delayUnlessAborted(STOP_HINT_MS, start.signal);
    if (start.signal.aborted) return ManualStartResult.CANCELLED;
    const started = await startGifRecording(GifRecordingMode.MANUAL);
    if (start.signal.aborted) {
      // Called off while the background was opening the session: drop it
      if (started) await cancelGifRecording();
      return ManualStartResult.CANCELLED;
    }
    if (!started) return ManualStartResult.FAILED;
  } finally {
    // A cancelled start may already have been replaced by a new one
    if (pendingStart === start) {
      pendingStart = null;
      setGifStartPending(false);
    }
  }
  attachListeners();
  await captureGifFrame({ kind: GifFrameKind.INITIAL, cueKind: null, point: null });
  return ManualStartResult.STARTED;
}

/** Stops listening and throws the recording away */
export async function cancelManualRecording() {
  detachManualListeners();
  await cancelGifRecording();
}

/**
 * Called when a page loads: the background knows whether this tab has a manual recording. If so, the new
 * content script listens again and takes a frame of the new page as the base of the next click.
 */
export async function resumeManualRecording() {
  if (isGifRecordingActive(GifRecordingMode.MANUAL)) return;
  const sessionId = await findActiveSession(GifRecordingMode.MANUAL);
  if (!sessionId) return;
  adoptGifRecording(sessionId, GifRecordingMode.MANUAL);
  attachListeners();
  await captureGifFrame({ kind: GifFrameKind.INITIAL, cueKind: null, point: null });
}
