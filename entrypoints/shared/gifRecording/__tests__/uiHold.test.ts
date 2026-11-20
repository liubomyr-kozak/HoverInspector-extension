import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gifFailureMessage, gifGapsNote, gifTruncationNote } from "../messages";

type Reply = (message: { type: string }) => Promise<unknown>;

async function setup(reply: Reply) {
  vi.resetModules();
  vi.stubGlobal("browser", { runtime: { sendMessage: vi.fn(reply) } });
  vi.doMock("react-toastify", () => ({ toast: { error: vi.fn(), info: vi.fn(), warning: vi.fn(), success: vi.fn(), loading: vi.fn(() => 1), dismiss: vi.fn() } }));
  const host = document.createElement("hover-inspector");
  host.style.display = "block";
  document.body.appendChild(host);
  const client = await import("../client");
  const types = await import("../types");
  return { host, client, types };
}

const ok = () => Promise.resolve({ ok: true });

describe("the extension UI stays hidden for the whole recording and always comes back", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.doUnmock("react-toastify");
    document.body.innerHTML = "";
  });

  it("hides it at start and shows it after finish", async () => {
    const { host, client, types } = await setup((m) =>
      m.type === "gifRecordingFinish" ? Promise.resolve({ ok: true, base64: "R0lG", frameCount: 1 }) : ok(),
    );
    expect(await client.startGifRecording(types.GifRecordingMode.SCENARIO)).toBe(true);
    expect(host.style.display).toBe("none");
    await client.finishGifRecording();
    expect(host.style.display).toBe("block");
  });

  it("shows it again while the GIF is being built, so the user sees something is happening", async () => {
    let uiDuringBuild = "";
    const { host, client, types } = await setup((m) => {
      if (m.type !== "gifRecordingFinish") return ok();
      uiDuringBuild = host.style.display;
      return Promise.resolve({ ok: true, base64: "R0lG", frameCount: 1 });
    });
    await client.startGifRecording(types.GifRecordingMode.SCENARIO);
    await client.finishGifRecording();
    expect(uiDuringBuild).toBe("block");
  });

  it("shows it again after cancel", async () => {
    const { host, client, types } = await setup(() => ok());
    await client.startGifRecording(types.GifRecordingMode.MANUAL);
    expect(host.style.display).toBe("none");
    await client.cancelGifRecording();
    expect(host.style.display).toBe("block");
  });

  it("shows it again when a finish fails", async () => {
    const { host, client, types } = await setup((m) =>
      m.type === "gifRecordingFinish" ? Promise.resolve({ ok: false, error: "tab-in-background" }) : ok(),
    );
    await client.startGifRecording(types.GifRecordingMode.SCENARIO);
    expect(await client.finishGifRecording()).toBeNull();
    expect(host.style.display).toBe("block");
    expect(client.getLastGifFailure()).toContain("background");
  });

  it("hides it at once when a new page adopts a recording, and shows it when the session is gone", async () => {
    const { host, client, types } = await setup((m) =>
      m.type === "gifRecordingFrame" ? Promise.resolve({ ok: false, error: "unknown-session" }) : ok(),
    );
    client.adoptGifRecording("abcd-1234-efgh", types.GifRecordingMode.SCENARIO);
    expect(host.style.display).toBe("none");
    const captured = client.captureGifFrame({ kind: types.GifFrameKind.BEFORE, cueKind: types.GifCueKind.CLICK, point: { x: 1, y: 1 } });
    await vi.advanceTimersByTimeAsync(10);
    await expect(captured).resolves.toBe(false);
    expect(host.style.display).toBe("block");
    expect(client.isGifRecordingActive()).toBe(false);
  });

  it("keeps recording after a frame that failed to capture", async () => {
    const { host, client, types } = await setup((m) =>
      m.type === "gifRecordingFrame" ? Promise.resolve({ ok: false, error: "capture-failed" }) : ok(),
    );
    await client.startGifRecording(types.GifRecordingMode.SCENARIO);
    const captured = client.captureGifFrame({ kind: types.GifFrameKind.BEFORE, cueKind: types.GifCueKind.POINT, point: { x: 1, y: 1 } });
    await vi.advanceTimersByTimeAsync(10);
    await expect(captured).resolves.toBe(false);
    expect(client.isGifRecordingActive()).toBe(true);
    expect(host.style.display).toBe("none");
  });

  it("restores the UI when nobody ends the recording (watchdog)", async () => {
    const { host, client, types } = await setup(() => ok());
    await client.startGifRecording(types.GifRecordingMode.MANUAL);
    await vi.advanceTimersByTimeAsync(client.UI_HOLD_LIMIT_MS + 10);
    expect(host.style.display).toBe("block");
    expect(client.isGifRecordingActive()).toBe(false);
  });
});

describe("messages for the user", () => {
  it("explains why nothing was recorded", () => {
    expect(gifFailureMessage("tab-in-background")).toMatch(/background/);
    expect(gifFailureMessage("capture-failed")).toMatch(/screenshots/);
    expect(gifFailureMessage("too-large")).toMatch(/too large/);
    expect(gifFailureMessage(undefined)).toMatch(/could not be saved/);
  });

  it("names the limit that ended a recording early", () => {
    expect(gifTruncationNote("frames")).toBe("GIF stopped at 300 frames");
    expect(gifTruncationNote("size")).toMatch(/too large/);
    expect(gifTruncationNote(undefined)).toBeNull();
  });

  it("tells about gaps in a GIF", () => {
    expect(gifGapsNote(2, 0)).toMatch(/background/);
    expect(gifGapsNote(0, 1)).toMatch(/screenshots/);
    expect(gifGapsNote(0, 0)).toBeNull();
    expect(gifGapsNote(undefined, undefined)).toBeNull();
  });
});
