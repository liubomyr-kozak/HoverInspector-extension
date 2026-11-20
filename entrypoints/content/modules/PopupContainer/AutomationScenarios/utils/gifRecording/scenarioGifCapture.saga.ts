import { call, delay } from "redux-saga/effects";
import { captureGifFrame, isGifRecordingActive } from "@entrypoints/shared/gifRecording/client";
import { GifCueKind, GifFrameKind, GifRecordingMode, type GifPoint } from "@entrypoints/shared/gifRecording/types";
import { isPageUnloading } from "../executionSession";
import { getCuePoint } from "../replayCue/replayCueGeometry";
import { ReplayCueKind } from "../replayCue/types";

/**
 * Frames of a scenario run for the GIF: one before a pointer step acts (cursor not shown yet) and one after.
 * Both sagas return at once, without measuring anything or sending a message, unless a scenario or agent GIF
 * recording is running in this tab. Live Watching replays share the step executors and are unaffected.
 */

/** The page gets this long to react to the step before its "after" frame */
export const AFTER_STEP_DELAY_MS = 150;

interface PendingStep {
  point: GifPoint;
  cueKind: GifCueKind;
}

// Set by the "before" frame and consumed by the "after" frame of the same step
let pending: PendingStep | null = null;

/** A scenario run's own recording, or an AI agent's recording during which it plays steps */
const isRecordingSteps = () => isGifRecordingActive(GifRecordingMode.SCENARIO) || isGifRecordingActive(GifRecordingMode.AGENT);

/** Call after the element is scrolled into view and before the replay cue shows */
export function* captureBeforeCue(element: Element, kind: ReplayCueKind) {
  pending = null;
  if (!isRecordingSteps()) return;
  try {
    const point = getCuePoint(element.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight });
    const cueKind = kind === ReplayCueKind.CLICK ? GifCueKind.CLICK : GifCueKind.POINT;
    pending = { point, cueKind };
    yield call(captureGifFrame, { kind: GifFrameKind.BEFORE, cueKind, point });
  } catch (error) {
    console.warn("GIF frame before the step failed", error);
  }
}

/** Call after a step finished: captures the page as the step left it, if the step was a pointer step */
export function* captureAfterStep() {
  const step = pending;
  pending = null;
  if (!step || !isRecordingSteps() || isPageUnloading()) return;
  try {
    yield delay(AFTER_STEP_DELAY_MS);
    if (isPageUnloading()) return;
    yield call(captureGifFrame, { kind: GifFrameKind.AFTER, cueKind: step.cueKind, point: step.point });
  } catch (error) {
    console.warn("GIF frame after the step failed", error);
  }
}
