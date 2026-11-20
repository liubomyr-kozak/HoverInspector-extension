import { afterEach, describe, expect, it, vi } from "vitest";

async function setup(stopRequested: boolean) {
  vi.resetModules();
  vi.stubGlobal("browser", {
    runtime: {
      sendMessage: vi.fn((message: { type: string; data: { sessionId?: string } }) =>
        Promise.resolve({ ok: true, stopRequested: stopRequested && !!message.data.sessionId }),
      ),
    },
  });
  const client = await import("../client");
  const { GifRecordingMode } = await import("../types");
  const handler = vi.fn();
  client.onGifStopRequested(handler);
  return { client, GifRecordingMode, handler };
}

describe("a page that goes on with a recording the user asked to stop", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("learns of it when it takes the recording over, before the caller goes on", async () => {
    const { client, GifRecordingMode, handler } = await setup(true);
    await expect(client.adoptGifRecording("abcd-1234-efgh", GifRecordingMode.SCENARIO)).resolves.toBe(true);
    expect(handler).toHaveBeenCalled();
    await client.cancelGifRecording();
  });

  it("goes on recording when nothing was asked", async () => {
    const { client, GifRecordingMode, handler } = await setup(false);
    await expect(client.adoptGifRecording("abcd-1234-efgh", GifRecordingMode.MANUAL)).resolves.toBe(false);
    expect(handler).not.toHaveBeenCalled();
    await client.cancelGifRecording();
  });

  it("forgets a scenario stop once the recording is over", async () => {
    const { client, GifRecordingMode } = await setup(false);
    await client.adoptGifRecording("abcd-1234-efgh", GifRecordingMode.SCENARIO);
    client.noteGifStopRequested();
    expect(client.isGifStopRequested()).toBe(true);
    await client.cancelGifRecording();
    expect(client.isGifStopRequested()).toBe(false);
  });
});
