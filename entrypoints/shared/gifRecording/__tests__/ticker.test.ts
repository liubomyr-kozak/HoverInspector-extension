import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GIF_TICK_MS } from "../timing";

type Message = { type: string; data?: { kind?: string } };

async function setup(frameAnswer: Record<string, unknown> = { ok: true, captured: true }) {
  vi.resetModules();
  const sent: Message[] = [];
  const sendMessage = vi.fn(async (message: Message) => {
    sent.push(message);
    if (message.type === "gifRecordingFrame") return frameAnswer;
    if (message.type === "gifRecordingFinish") return { ok: true, base64: "R0lG", frameCount: 1 };
    return { ok: true };
  });
  vi.stubGlobal("browser", { runtime: { sendMessage } });
  vi.doMock("react-toastify", () => ({ toast: { error: vi.fn(), info: vi.fn(), loading: vi.fn(() => 1), dismiss: vi.fn() } }));
  document.body.appendChild(document.createElement("hover-inspector"));
  const client = await import("../client");
  const types = await import("../types");
  const ticks = () => sent.filter((m) => m.type === "gifRecordingFrame" && m.data?.kind === "tick").length;
  return { client, types, ticks };
}

describe("the recording's timer takes a frame every few hundred ms, whatever the page does", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.doUnmock("react-toastify");
    document.body.innerHTML = "";
  });

  it("starts with a frame right away and keeps going until the recording ends", async () => {
    const { client, types, ticks } = await setup();
    await client.startGifRecording(types.GifRecordingMode.AGENT, { agentGifDir: "/tmp/gifs" });
    await vi.advanceTimersByTimeAsync(0);
    expect(ticks()).toBe(1);
    await vi.advanceTimersByTimeAsync(GIF_TICK_MS * 3);
    expect(ticks()).toBe(4);
    await client.finishGifRecording();
    await vi.advanceTimersByTimeAsync(GIF_TICK_MS * 5);
    expect(ticks()).toBe(4);
  });

  it("slows down when the background thinned out a long recording", async () => {
    const { client, types, ticks } = await setup({ ok: true, captured: true, tickMs: GIF_TICK_MS * 2 });
    await client.startGifRecording(types.GifRecordingMode.SCENARIO);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(GIF_TICK_MS * 4);
    expect(ticks()).toBe(3);
    await client.cancelGifRecording();
  });

  it("adds no frame while the replay pointer is on screen: the step's own frames show it", async () => {
    const { client, types, ticks } = await setup();
    const host = document.querySelector("hover-inspector") as HTMLElement;
    const cue = document.createElement("div");
    cue.setAttribute("data-hi-replay-cue", "");
    host.attachShadow({ mode: "open" }).appendChild(cue);
    await client.startGifRecording(types.GifRecordingMode.SCENARIO);
    await vi.advanceTimersByTimeAsync(GIF_TICK_MS * 3);
    expect(ticks()).toBe(0);
    cue.remove();
    await vi.advanceTimersByTimeAsync(GIF_TICK_MS);
    expect(ticks()).toBe(1);
    await client.cancelGifRecording();
  });
});
