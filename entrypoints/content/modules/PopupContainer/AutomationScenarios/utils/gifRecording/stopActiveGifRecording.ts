import { store } from "@entrypoints/content/store/createStore.ts";
import { automationActions } from "@entrypoints/content/store/automation/automation.slice.ts";
import { getGifRecorderState, GifRecorderPhase, noteGifStopRequested } from "@entrypoints/shared/gifRecording/client";
import { MANUAL_RECORDING_NAME } from "@entrypoints/shared/gifRecording/filename";
import { cancelPendingManualStart, detachManualListeners, isManualStartPending } from "@entrypoints/shared/gifRecording/manualRecorder";
import { GifRecordingMode, type GifStopAnswer } from "@entrypoints/shared/gifRecording/types";
import { saveRecordedGif } from "./saveRecordedGif";

const AGENT_RECORDING_NAME = "agent recording";

let stopping: Promise<void> | null = null;

/**
 * While a GIF is being recorded the extension's UI (with its Stop buttons) is hidden, so the user stops with Esc or
 * with the toolbar icon (see stopGifFromToolbar); turning the extension off in another way stops it too. A manual
 * or AI agent recording is finished and saved, a scenario or draft run is stopped and what was captured is saved.
 * A recording that has not begun yet (its hint is still showing) is called off instead.
 * A call while a stop is under way joins it: the recorder still says RECORDING until the last frame is captured,
 * and a second finish would fail.
 */
export function stopActiveGifRecording(): Promise<void> {
  cancelPendingManualStart();
  stopping ??= stopRecording().finally(() => {
    stopping = null;
  });
  return stopping;
}

async function stopRecording(): Promise<void> {
  const { phase, mode } = getGifRecorderState();
  if (phase !== GifRecorderPhase.RECORDING) return;
  if (mode === GifRecordingMode.MANUAL) {
    detachManualListeners();
    await saveRecordedGif(MANUAL_RECORDING_NAME);
    return;
  }
  // The user ended an AI agent's recording: what was recorded goes to Downloads
  if (mode === GifRecordingMode.AGENT) {
    await saveRecordedGif(AGENT_RECORDING_NAME);
    return;
  }
  // The run's own saga ends the recording when it winds down (see finishScenarioGif)
  noteGifStopRequested();
  store.dispatch(automationActions.setShouldStop(true));
}

/**
 * A click on the toolbar icon marked "REC". Answers at once (the encoding takes longer than the background waits).
 * While the GIF is being built the click is taken and does nothing, like Esc.
 */
export function stopGifFromToolbar(): GifStopAnswer {
  const handled = getGifRecorderState().phase !== GifRecorderPhase.IDLE || isManualStartPending();
  if (handled) void stopActiveGifRecording();
  return { handled };
}
