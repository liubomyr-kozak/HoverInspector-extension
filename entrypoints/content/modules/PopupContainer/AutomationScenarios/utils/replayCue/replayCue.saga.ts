import { call, cancelled, delay } from "redux-saga/effects";
import { dismissReplayCue, moveReplayCue, pulseReplayCue, scheduleReplayCueDismiss } from "./replayCue";
import { captureBeforeCue } from "../gifRecording/scenarioGifCapture.saga";
import { ReplayCueKind } from "./types";

/**
 * Shows where a replayed step acts: the pointer travels to the element, the step waits for it to arrive,
 * and for a click a pulse marks the point as the caller clicks. The element itself is not highlighted.
 * Call it after the element was scrolled into view, right before the action. When the run is cancelled
 * the cue is removed at once; otherwise it fades away shortly after the last step.
 */
export function* showReplayCue(element: Element, kind: ReplayCueKind) {
  try {
    // A GIF recording takes its "before" frame now: scrolled into place, the cue not yet drawn
    yield call(captureBeforeCue, element, kind);
    const { point, waitMs } = moveReplayCue(element);
    if (waitMs > 0) yield delay(waitMs);
    if (point && kind === ReplayCueKind.CLICK) yield call(pulseReplayCue, point);
  } finally {
    if (yield cancelled()) {
      dismissReplayCue();
    } else {
      scheduleReplayCueDismiss();
    }
  }
}
