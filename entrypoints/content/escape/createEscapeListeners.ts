import { getEscapeAction } from "./getEscapeAction";
import { EscapeAction, type EscapeListenerOptions } from "./types";

/** The two keydown listeners behind Esc: one for the GIF recording, one that turns the extension off */
export function createEscapeListeners({ getContext, stopGif, deactivate }: EscapeListenerOptions) {
  // Calling off a pending start changes the context at once: the second listener must not read the same key
  // press as "turn the extension off"
  let handledByGif: KeyboardEvent | null = null;

  return {
    /** Capture phase, so a page that stops Esc cannot keep a recording going. The page still gets the key. */
    onCapture(event: KeyboardEvent) {
      if (getEscapeAction(event, getContext()) !== EscapeAction.STOP_GIF) return;
      handledByGif = event;
      stopGif();
    },
    /** Bubble phase: our popovers and editors get Esc first and mark it handled */
    onBubble(event: KeyboardEvent) {
      if (event === handledByGif) return;
      if (getEscapeAction(event, getContext()) === EscapeAction.DEACTIVATE) deactivate();
    },
  };
}
