import { afterEach, describe, expect, it, vi } from "vitest";

const sent: boolean[] = [];

async function setup() {
  vi.resetModules();
  sent.length = 0;
  vi.stubGlobal("browser", {
    runtime: {
      sendMessage: vi.fn((message: { type: string; data: { on: boolean } }) => {
        if (message.type === "gifRecordingIndicator") sent.push(message.data.on);
        return Promise.resolve(
          message.type === "gifRecordingFinish" ? { ok: true, base64: "R0lG", frameCount: 1 } : { ok: true },
        );
      }),
    },
  });
  vi.doMock("react-toastify", () => ({ toast: { error: vi.fn(), loading: vi.fn(() => 1), dismiss: vi.fn() } }));
  const client = await import("../client");
  const types = await import("../types");
  return { client, types };
}

describe("what the toolbar icon is told", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("react-toastify");
  });

  it("is on from the start until the GIF is built", async () => {
    const { client, types } = await setup();
    await client.startGifRecording(types.GifRecordingMode.SCENARIO);
    expect(sent).toEqual([true]);
    await client.finishGifRecording();
    // Still on while the GIF is built, off afterwards
    expect(sent).toEqual([true, true, false]);
  });

  it("goes off on cancel, and comes back when a new page adopts the recording", async () => {
    const { client, types } = await setup();
    await client.startGifRecording(types.GifRecordingMode.MANUAL);
    await client.cancelGifRecording();
    expect(sent.at(-1)).toBe(false);
    client.adoptGifRecording("abcd-1234-efgh", types.GifRecordingMode.MANUAL);
    expect(sent.at(-1)).toBe(true);
    await client.cancelGifRecording();
  });

  it("stays on when the pending start ends because the recording began", async () => {
    const { client, types } = await setup();
    client.setGifStartPending(true);
    await client.startGifRecording(types.GifRecordingMode.MANUAL);
    client.setGifStartPending(false);
    expect(sent).toEqual([true, true, true]);
    await client.cancelGifRecording();
    expect(sent.at(-1)).toBe(false);
  });
});
