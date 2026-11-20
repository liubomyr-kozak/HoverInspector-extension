import { describe, expect, it, vi } from "vitest";
import { GifRecorderPhase } from "@entrypoints/shared/gifRecording/client";
import { createEscapeListeners } from "../createEscapeListeners";

const press = () =>
  ({
    key: "Escape",
    isTrusted: true,
    repeat: false,
    defaultPrevented: false,
    composedPath: () => [document.body],
  }) as unknown as KeyboardEvent;

describe("createEscapeListeners", () => {
  it("calls off a pending GIF start and keeps the extension on, although nothing is pending any more", () => {
    let pending = true;
    const stopGif = vi.fn(() => {
      pending = false;
    });
    const deactivate = vi.fn();
    const { onCapture, onBubble } = createEscapeListeners({
      getContext: () => ({
        shadowHost: document.createElement("hover-inspector"),
        isRecordingSteps: false,
        gifPhase: GifRecorderPhase.IDLE,
        isGifStartPending: pending,
      }),
      stopGif,
      deactivate,
    });

    const first = press();
    onCapture(first);
    onBubble(first);
    expect(stopGif).toHaveBeenCalledTimes(1);
    expect(deactivate).not.toHaveBeenCalled();

    // The next press is an ordinary Esc again
    const second = press();
    onCapture(second);
    onBubble(second);
    expect(stopGif).toHaveBeenCalledTimes(1);
    expect(deactivate).toHaveBeenCalledTimes(1);
  });
});
