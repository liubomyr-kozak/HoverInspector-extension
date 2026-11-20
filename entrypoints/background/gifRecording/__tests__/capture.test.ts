import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type DetachListener = (source: { tabId?: number }, reason: string) => void;

interface ChromeStubOptions {
  /** The user's "Record GIFs in background tabs" setting */
  granted: boolean;
  /** Firefox and Safari builds have no chrome.debugger */
  debuggerApi: boolean;
  active: boolean;
}

function stubChrome({ granted, debuggerApi, active }: ChromeStubOptions) {
  const detachListeners: DetachListener[] = [];
  const debuggerApiStub = {
    attach: vi.fn(() => Promise.resolve()),
    detach: vi.fn(() => Promise.resolve()),
    sendCommand: vi.fn(() => Promise.resolve({ data: "QUJD" })),
    onDetach: { addListener: vi.fn((listener: DetachListener) => detachListeners.push(listener)) },
  };
  const chromeStub = {
    storage: { local: { get: vi.fn(() => Promise.resolve({ gifRecordingInBackground: granted })) } },
    tabs: {
      get: vi.fn((tabId: number) => Promise.resolve({ id: tabId, active, windowId: 9 })),
      captureVisibleTab: vi.fn(() => Promise.resolve("data:image/png;base64,VklT")),
    },
    ...(debuggerApi ? { debugger: debuggerApiStub } : {}),
  };
  vi.stubGlobal("chrome", chromeStub);
  return { chromeStub, debuggerApiStub, detachListeners };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => Promise.resolve({ blob: () => Promise.resolve(new Blob([url])) })),
  );
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(() => Promise.resolve({ width: 1600, height: 1200, close: () => undefined })),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Runs the capture while letting the module's pauses pass */
async function capture(tabId: number) {
  const { captureTabImage } = await import("../capture");
  const pending = captureTabImage(tabId);
  await vi.runAllTimersAsync();
  return pending;
}

describe("captureTabImage", () => {
  it("captures a background tab through the debugger when the setting is on", async () => {
    const { chromeStub, debuggerApiStub } = stubChrome({ granted: true, debuggerApi: true, active: false });

    const outcome = await capture(7);

    expect(outcome).toEqual({ image: { image: expect.any(Blob), width: 1600, height: 1200 } });
    expect(debuggerApiStub.attach).toHaveBeenCalledWith({ tabId: 7 }, "1.3");
    expect(debuggerApiStub.sendCommand).toHaveBeenCalledWith({ tabId: 7 }, "Page.captureScreenshot", { format: "png" });
    expect(chromeStub.tabs.captureVisibleTab).not.toHaveBeenCalled();
  });

  it("attaches once for many frames of the same tab", async () => {
    const { debuggerApiStub } = stubChrome({ granted: true, debuggerApi: true, active: false });

    await capture(7);
    const { captureTabImage } = await import("../capture");
    const second = captureTabImage(7);
    await vi.runAllTimersAsync();
    await second;

    expect(debuggerApiStub.attach).toHaveBeenCalledTimes(1);
    expect(debuggerApiStub.sendCommand).toHaveBeenCalledTimes(2);
  });

  it("skips a background tab when the setting is off", async () => {
    const { chromeStub } = stubChrome({ granted: false, debuggerApi: true, active: false });

    expect(await capture(7)).toEqual({ skipped: "tab-in-background" });
    expect(chromeStub.tabs.captureVisibleTab).not.toHaveBeenCalled();
  });

  it("uses the visible-tab capture for the front tab when the setting is off", async () => {
    const { chromeStub } = stubChrome({ granted: false, debuggerApi: false, active: true });

    expect(await capture(7)).toEqual({ image: { image: expect.any(Blob), width: 1600, height: 1200 } });
    expect(chromeStub.tabs.captureVisibleTab).toHaveBeenCalledWith(9, { format: "png" });
  });

  it("falls back to the visible-tab capture after the user closes the debugging bar", async () => {
    const { chromeStub, debuggerApiStub, detachListeners } = stubChrome({ granted: true, debuggerApi: true, active: true });

    await capture(7);
    detachListeners.forEach((listener) => listener({ tabId: 7 }, "canceled_by_user"));
    await capture(7);

    expect(debuggerApiStub.sendCommand).toHaveBeenCalledTimes(1);
    expect(chromeStub.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
  });

  it("falls back to the visible-tab capture when another debugger holds the tab", async () => {
    const { chromeStub, debuggerApiStub } = stubChrome({ granted: true, debuggerApi: true, active: true });
    debuggerApiStub.attach.mockRejectedValue(new Error("Another debugger is already attached to the tab with id: 7."));
    debuggerApiStub.sendCommand.mockRejectedValue(new Error("Detached"));

    expect(await capture(7)).toEqual({ image: { image: expect.any(Blob), width: 1600, height: 1200 } });
    expect(chromeStub.tabs.captureVisibleTab).toHaveBeenCalled();
  });
});

describe("detachUnusedDebuggers", () => {
  it("detaches tabs no recording uses and keeps the others", async () => {
    const { debuggerApiStub } = stubChrome({ granted: true, debuggerApi: true, active: false });
    const { attachDebugger, detachUnusedDebuggers } = await import("../debuggerCapture");

    await attachDebugger(1);
    await attachDebugger(2);
    await detachUnusedDebuggers(new Set([2]));

    expect(debuggerApiStub.detach).toHaveBeenCalledTimes(1);
    expect(debuggerApiStub.detach).toHaveBeenCalledWith({ tabId: 1 });
  });
});

describe("captureTabOnceWithDebugger", () => {
  it("ends a session it opened just for the shot", async () => {
    const { debuggerApiStub } = stubChrome({ granted: true, debuggerApi: true, active: false });
    const { captureTabOnceWithDebugger } = await import("../debuggerCapture");

    expect(await captureTabOnceWithDebugger(5)).toBe("data:image/png;base64,QUJD");
    expect(debuggerApiStub.detach).toHaveBeenCalledWith({ tabId: 5 });
  });

  it("keeps the session of a tab a recording already debugs", async () => {
    const { debuggerApiStub } = stubChrome({ granted: true, debuggerApi: true, active: false });
    const { attachDebugger, captureTabOnceWithDebugger } = await import("../debuggerCapture");

    await attachDebugger(5);
    await captureTabOnceWithDebugger(5);
    expect(debuggerApiStub.detach).not.toHaveBeenCalled();
  });
});

it("ignores the setting where the browser has no debugger", async () => {
  const { chromeStub } = stubChrome({ granted: true, debuggerApi: false, active: false });

  expect(await capture(7)).toEqual({ skipped: "tab-in-background" });
  expect(chromeStub.tabs.captureVisibleTab).not.toHaveBeenCalled();
});
