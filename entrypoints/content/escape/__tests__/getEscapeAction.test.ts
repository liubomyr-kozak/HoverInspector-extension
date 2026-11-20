import { describe, expect, it } from "vitest";
import { GifRecorderPhase } from "@entrypoints/shared/gifRecording/client";
import { getEscapeAction } from "../getEscapeAction";
import { EscapeAction, type EscapeContext } from "../types";

const shadowHost = document.createElement("hover-inspector");

/** A plain object: jsdom events are never trusted, and isTrusted cannot be overridden on them */
const press = (init: Partial<KeyboardEvent> = {}, path: EventTarget[] = [document.body]) =>
  ({
    key: "Escape",
    isTrusted: true,
    repeat: false,
    defaultPrevented: false,
    composedPath: () => path,
    ...init,
  }) as KeyboardEvent;

const context = (overrides: Partial<EscapeContext> = {}): EscapeContext => ({
  shadowHost,
  isRecordingSteps: false,
  gifPhase: GifRecorderPhase.IDLE,
  isGifStartPending: false,
  ...overrides,
});

const recording = context({ gifPhase: GifRecorderPhase.RECORDING });
const saving = context({ gifPhase: GifRecorderPhase.SAVING });

describe("getEscapeAction", () => {
  it("turns the extension off when nothing else claims Esc", () => {
    expect(getEscapeAction(press(), context())).toBe(EscapeAction.DEACTIVATE);
  });

  it("stops a GIF recording instead of turning the extension off, even if the page cancels Esc", () => {
    expect(getEscapeAction(press(), recording)).toBe(EscapeAction.STOP_GIF);
    expect(getEscapeAction(press({ defaultPrevented: true }), recording)).toBe(EscapeAction.STOP_GIF);
  });

  it("calls off a recording that has not begun instead of turning the extension off", () => {
    expect(getEscapeAction(press(), context({ isGifStartPending: true }))).toBe(EscapeAction.STOP_GIF);
  });

  it("does nothing while the GIF is being built", () => {
    expect(getEscapeAction(press(), saving)).toBe(EscapeAction.SWALLOW);
  });

  it("ignores other keys, scripted presses and a held key", () => {
    expect(getEscapeAction(press({ key: "Enter" }), recording)).toBe(EscapeAction.IGNORE);
    expect(getEscapeAction(press({ isTrusted: false }), recording)).toBe(EscapeAction.IGNORE);
    expect(getEscapeAction(press({ repeat: true }), context())).toBe(EscapeAction.IGNORE);
  });

  it("leaves Esc to a text field", () => {
    const input = document.createElement("input");
    expect(getEscapeAction(press({}, [input]), recording)).toBe(EscapeAction.IGNORE);
    expect(getEscapeAction(press({}, [input]), context())).toBe(EscapeAction.IGNORE);
  });

  it("leaves Esc on the page to a step recording, but not Esc in our panel", () => {
    const steps = context({ isRecordingSteps: true });
    expect(getEscapeAction(press(), steps)).toBe(EscapeAction.IGNORE);
    expect(getEscapeAction(press({}, [document.createElement("div"), shadowHost]), steps)).toBe(EscapeAction.DEACTIVATE);
  });

  it("leaves Esc to our open overlay, and to whoever already handled it", () => {
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    expect(getEscapeAction(press({}, [menu, shadowHost]), context())).toBe(EscapeAction.IGNORE);
    expect(getEscapeAction(press({ defaultPrevented: true }), context())).toBe(EscapeAction.IGNORE);
  });
});
