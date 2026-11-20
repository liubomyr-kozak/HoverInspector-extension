import { afterEach, describe, expect, it, vi } from "vitest";

const saveRecordedGif = vi.fn();
const detachManualListeners = vi.fn();
const cancelPendingManualStart = vi.fn();
const noteGifStopRequested = vi.fn();
const dispatch = vi.fn();

async function setup({ phase = "recording", pending = false, mode = "manual" } = {}) {
  vi.resetModules();
  vi.doMock("@entrypoints/content/store/createStore.ts", () => ({ store: { dispatch } }));
  vi.doMock("@entrypoints/content/store/automation/automation.slice.ts", () => ({
    automationActions: { setShouldStop: (value: boolean) => ({ type: "setShouldStop", payload: value }) },
  }));
  vi.doMock("@entrypoints/shared/gifRecording/manualRecorder", () => ({
    cancelPendingManualStart,
    detachManualListeners,
    isManualStartPending: () => pending,
  }));
  vi.doMock("@entrypoints/shared/gifRecording/client", () => ({
    GifRecorderPhase: { IDLE: "idle", RECORDING: "recording", SAVING: "saving" },
    // Stays "recording" while the last frame is still being captured
    getGifRecorderState: () => ({ phase, mode, sessionId: "abc" }),
    noteGifStopRequested,
  }));
  vi.doMock("../saveRecordedGif", () => ({ saveRecordedGif }));
  return import("../stopActiveGifRecording");
}

describe("stopActiveGifRecording", () => {
  afterEach(() => vi.clearAllMocks());

  it("saves once when asked again before the first save ended (second Esc, toolbar icon)", async () => {
    let finishSave: () => void = () => undefined;
    saveRecordedGif.mockImplementationOnce(() => new Promise<void>((resolve) => (finishSave = resolve)));
    const { stopActiveGifRecording } = await setup();

    const first = stopActiveGifRecording();
    const second = stopActiveGifRecording();
    expect(saveRecordedGif).toHaveBeenCalledTimes(1);
    // Every call also calls off a start that has not begun yet
    expect(cancelPendingManualStart).toHaveBeenCalledTimes(2);
    finishSave();
    await Promise.all([first, second]);

    // The next recording can be stopped again
    await stopActiveGifRecording();
    expect(saveRecordedGif).toHaveBeenCalledTimes(2);
  });
});

describe("stopping a scenario run's recording", () => {
  afterEach(() => vi.clearAllMocks());

  it("stops the run, also one that is only about to play its steps", async () => {
    const { stopActiveGifRecording } = await setup({ mode: "scenario" });
    await stopActiveGifRecording();
    expect(noteGifStopRequested).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: "setShouldStop", payload: true });
    expect(saveRecordedGif).not.toHaveBeenCalled();
  });
});

describe("stopGifFromToolbar", () => {
  afterEach(() => vi.clearAllMocks());

  it("takes the click while recording, starting or building the GIF", async () => {
    for (const state of [{ phase: "recording" }, { phase: "idle", pending: true }, { phase: "saving" }]) {
      const { stopGifFromToolbar } = await setup(state);
      expect(stopGifFromToolbar()).toEqual({ handled: true });
    }
  });

  it("hands the click back when there is nothing to stop", async () => {
    const { stopGifFromToolbar } = await setup({ phase: "idle" });
    expect(stopGifFromToolbar()).toEqual({ handled: false });
    expect(cancelPendingManualStart).not.toHaveBeenCalled();
  });
});
