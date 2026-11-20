import { afterEach, describe, expect, it, vi } from "vitest";
import { isWatchCaptureRunning, startWatchCapture, stopWatchCapture } from "../capture";
import { WatchEventKind } from "../types";
import { ChunkWriter } from "../watchLogStorage";

describe("capture of a page that leaves before the background answers", () => {
  afterEach(() => stopWatchCapture());

  it("hands over the queued events once on pagehide", () => {
    const release = vi.fn();
    startWatchCapture({ pageStart: true, confirmed: new Promise(() => {}), releaseUnconfirmed: release });

    window.dispatchEvent(new Event("pagehide"));
    expect(release).toHaveBeenCalledTimes(1);
    const [events] = release.mock.calls[0];
    expect(events).toHaveLength(1);
    expect(events[0].kind).toBe(WatchEventKind.NAVIGATE);

    window.dispatchEvent(new Event("pagehide"));
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("does not hand over anything when the answer already came", async () => {
    const release = vi.fn();
    startWatchCapture({ pageStart: true, confirmed: Promise.resolve({ capture: true, tabId: 1 }), releaseUnconfirmed: release });
    await new Promise((resolve) => setTimeout(resolve, 0));
    window.dispatchEvent(new Event("pagehide"));
    expect(release).not.toHaveBeenCalled();
  });
});

describe("capture started at page start while the panel is switched on", () => {
  afterEach(() => {
    stopWatchCapture();
    vi.restoreAllMocks();
  });

  const deferredAnswer = () => {
    let answer!: (value: { capture: boolean; tabId: number | null }) => void;
    const confirmed = new Promise<{ capture: boolean; tabId: number | null }>((resolve) => {
      answer = resolve;
    });
    return { confirmed, answer };
  };
  const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("keeps the page when the panel confirms before a negative answer arrives", async () => {
    const add = vi.spyOn(ChunkWriter.prototype, "add");
    const release = vi.fn();
    const { confirmed, answer } = deferredAnswer();
    startWatchCapture({ pageStart: true, confirmed, releaseUnconfirmed: release });
    expect(add).not.toHaveBeenCalled();

    startWatchCapture();
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0].kind).toBe(WatchEventKind.NAVIGATE);

    answer({ capture: false, tabId: 7 });
    await flushPromises();
    expect(isWatchCaptureRunning()).toBe(true);
    expect(add).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("pagehide"));
    expect(release).not.toHaveBeenCalled();
  });

  it("still stops on a negative answer when the panel did not confirm", async () => {
    const add = vi.spyOn(ChunkWriter.prototype, "add");
    const { confirmed, answer } = deferredAnswer();
    startWatchCapture({ pageStart: true, confirmed });

    answer({ capture: false, tabId: 7 });
    await flushPromises();
    expect(isWatchCaptureRunning()).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });
});

describe("page title after a same-document navigation", () => {
  afterEach(() => {
    stopWatchCapture();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.title = "";
    window.history.replaceState(null, "", "/");
  });

  const navigateTo = (path: string) => {
    window.history.pushState(null, "", path);
    window.dispatchEvent(new Event("popstate"));
  };

  it("renames the navigation row when the title changes later", async () => {
    vi.useFakeTimers();
    const add = vi.spyOn(ChunkWriter.prototype, "add");
    const update = vi.spyOn(ChunkWriter.prototype, "update");
    document.title = "APEX - Organizations";
    startWatchCapture();
    add.mockClear();

    navigateTo("/contractual");
    expect(add.mock.calls[0][0].label).toBe("APEX - Organizations");
    await vi.advanceTimersByTimeAsync(300);
    document.title = "Contractual Organization";
    await vi.advanceTimersByTimeAsync(0);

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toBe(add.mock.calls[0][0].id);
    expect(update.mock.calls[0][1]).toEqual({ label: "Contractual Organization" });
  });

  it("keeps the label when the title never changes", async () => {
    vi.useFakeTimers();
    const update = vi.spyOn(ChunkWriter.prototype, "update");
    document.title = "Same";
    startWatchCapture();
    navigateTo("/a");
    await vi.advanceTimersByTimeAsync(4000);
    document.title = "Too late";
    await vi.advanceTimersByTimeAsync(0);
    expect(update).not.toHaveBeenCalled();
  });

  it("drops the first relabel when a newer navigation happens", async () => {
    vi.useFakeTimers();
    const add = vi.spyOn(ChunkWriter.prototype, "add");
    const update = vi.spyOn(ChunkWriter.prototype, "update");
    document.title = "Home";
    startWatchCapture();
    add.mockClear();

    navigateTo("/first");
    navigateTo("/second");
    expect(add).toHaveBeenCalledTimes(2);
    document.title = "Second page";
    await vi.advanceTimersByTimeAsync(0);

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toBe(add.mock.calls[1][0].id);
  });

  it("does not rename anything after stop", async () => {
    vi.useFakeTimers();
    const update = vi.spyOn(ChunkWriter.prototype, "update");
    document.title = "Home";
    startWatchCapture();
    navigateTo("/x");
    stopWatchCapture();
    document.title = "Other";
    await vi.advanceTimersByTimeAsync(0);
    expect(update).not.toHaveBeenCalled();
  });
});
