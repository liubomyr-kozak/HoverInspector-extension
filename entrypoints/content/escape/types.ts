import type { GifRecorderPhase } from "@entrypoints/shared/gifRecording/client";

/** What the extension does with a key press that may be the user's Esc */
export enum EscapeAction {
  IGNORE = "ignore",
  /** Stop the GIF recording and save it, or call off one that has not begun; the extension stays on */
  STOP_GIF = "stop-gif",
  /** The GIF is being built: Esc does nothing, in particular it does not turn the extension off */
  SWALLOW = "swallow",
  /** Turn the extension off in this tab */
  DEACTIVATE = "deactivate",
}

export interface EscapeContext {
  /** The extension's UI host element */
  shadowHost: EventTarget;
  /** A scenario is recording the user's steps right now (not paused) */
  isRecordingSteps: boolean;
  gifPhase: GifRecorderPhase;
  /** The user's own recording was asked for and has not begun yet */
  isGifStartPending: boolean;
}

export interface EscapeListenerOptions {
  getContext: () => EscapeContext;
  /** Stops the recording, or calls off the pending one */
  stopGif: () => void;
  deactivate: () => void;
}
