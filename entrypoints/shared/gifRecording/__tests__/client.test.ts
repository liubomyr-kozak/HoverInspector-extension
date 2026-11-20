import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withTimeout } from "../timeout";

describe("withTimeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("resolves to the fallback when the promise never settles", async () => {
    const result = withTimeout(new Promise<string>(() => undefined), 4000, null);
    await vi.advanceTimersByTimeAsync(4000);
    await expect(result).resolves.toBeNull();
  });

  it("passes through a value that arrives in time and clears the timer", async () => {
    await expect(withTimeout(Promise.resolve("ok"), 4000, null)).resolves.toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes through a rejection", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")), 4000, null)).rejects.toThrow("boom");
  });
});

describe("captureGifFrame", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("does not hang and ends with the UI back when the background never answers", async () => {
    // START answers at once; FRAME never does
    const sendMessage = vi.fn((message: { type: string }) =>
      message.type === "gifRecordingStart" ? Promise.resolve({ ok: true }) : new Promise(() => undefined),
    );
    vi.stubGlobal("browser", { runtime: { sendMessage } });
    const host = document.createElement("hover-inspector");
    host.style.display = "block";
    document.body.appendChild(host);

    const client = await import("../client");
    const { GifFrameKind, GifRecordingMode } = await import("../types");
    expect(await client.startGifRecording(GifRecordingMode.MANUAL)).toBe(true);

    const captured = client.captureGifFrame({ kind: GifFrameKind.INITIAL, cueKind: null, point: null });
    await vi.advanceTimersByTimeAsync(300);
    expect(host.style.display).toBe("none");

    await vi.advanceTimersByTimeAsync(client.FRAME_TIMEOUT_MS);
    await expect(captured).resolves.toBe(false);
    // The UI is hidden for the whole recording; the timeout only means this frame was not stored
    expect(host.style.display).toBe("none");
    expect(client.isGifRecordingActive()).toBe(true);
    // The cancel message is never answered here, but the UI comes back at once
    void client.cancelGifRecording();
    expect(host.style.display).toBe("block");
  });
});

describe("hideExtensionUi", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.head.innerHTML = "";
  });

  it("hides the host, marked nodes and border outlines, and restores them exactly", async () => {
    const { hideExtensionUi, EXTENSION_UI_ATTRIBUTE } = await import("../hiddenUi");
    const host = document.createElement("hover-inspector");
    host.style.display = "block";
    const marked = document.createElement("div");
    marked.setAttribute(EXTENSION_UI_ATTRIBUTE, "");
    const plain = document.createElement("div");
    const outlines = document.createElement("style");
    outlines.id = "hover-inspector-element-outline";
    document.head.appendChild(outlines);
    document.body.append(host, marked, plain);

    const restore = hideExtensionUi();
    expect(host.style.display).toBe("none");
    expect(marked.style.display).toBe("none");
    expect(plain.style.display).toBe("");
    expect(outlines.disabled).toBe(true);

    restore();
    expect(host.style.display).toBe("block");
    expect(marked.style.display).toBe("");
    expect(outlines.disabled).toBe(false);
  });
});
