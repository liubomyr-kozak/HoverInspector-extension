import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = {
  adoptGifRecording: vi.fn(),
  cancelGifRecording: vi.fn(() => Promise.resolve()),
  captureGifFrame: vi.fn(() => Promise.resolve(true)),
  findActiveSession: vi.fn(),
  isGifRecordingActive: vi.fn(() => false),
  setGifStartPending: vi.fn(),
  startGifRecording: vi.fn<() => Promise<boolean>>(),
};
const toast = { info: vi.fn(() => "hint"), dismiss: vi.fn() };

async function setup() {
  vi.resetModules();
  vi.doMock("../client", () => client);
  vi.doMock("react-toastify", () => ({ toast }));
  const recorder = await import("../manualRecorder");
  const { ManualStartResult } = await import("../types");
  return { recorder, ManualStartResult };
}

describe("a manual recording that has not begun yet", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    client.startGifRecording.mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("starts after the hint when nobody calls it off", async () => {
    const { recorder, ManualStartResult } = await setup();
    const result = recorder.startManualRecording();
    expect(recorder.isManualStartPending()).toBe(true);
    expect(client.setGifStartPending).toHaveBeenLastCalledWith(true);
    await vi.advanceTimersByTimeAsync(recorder.STOP_HINT_MS);
    await expect(result).resolves.toBe(ManualStartResult.STARTED);
    expect(recorder.isManualStartPending()).toBe(false);
    recorder.detachManualListeners();
  });

  it("is called off during the hint: the background is never asked and the hint goes away", async () => {
    const { recorder, ManualStartResult } = await setup();
    const result = recorder.startManualRecording();
    recorder.cancelPendingManualStart();
    await expect(result).resolves.toBe(ManualStartResult.CANCELLED);
    expect(client.startGifRecording).not.toHaveBeenCalled();
    expect(client.captureGifFrame).not.toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalledWith("hint");
    expect(client.setGifStartPending).toHaveBeenLastCalledWith(false);
    expect(recorder.isManualStartPending()).toBe(false);
  });

  it("drops the session when called off while the background is opening it", async () => {
    let open: (started: boolean) => void = () => undefined;
    client.startGifRecording.mockImplementationOnce(() => new Promise<boolean>((resolve) => (open = resolve)));
    const { recorder, ManualStartResult } = await setup();
    const result = recorder.startManualRecording();
    await vi.advanceTimersByTimeAsync(recorder.STOP_HINT_MS);
    recorder.cancelPendingManualStart();
    open(true);
    await expect(result).resolves.toBe(ManualStartResult.CANCELLED);
    expect(client.cancelGifRecording).toHaveBeenCalledTimes(1);
    expect(client.captureGifFrame).not.toHaveBeenCalled();
  });
});
