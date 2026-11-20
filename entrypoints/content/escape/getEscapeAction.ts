import { GifRecorderPhase } from "@entrypoints/shared/gifRecording/client";
import { EscapeAction, type EscapeContext } from "./types";

const TEXT_ENTRY_TAGS = ["INPUT", "TEXTAREA", "SELECT"];

/** An open dropdown, dialog or menu of ours, which Esc closes first */
const isOverlayNode = (node: EventTarget) =>
  node instanceof HTMLElement &&
  (/^(dialog|listbox|menu|combobox)$/.test(node.getAttribute("role") || "") ||
    /ant-(select|dropdown|popover|modal)/.test(typeof node.className === "string" ? node.className : ""));

/**
 * Decides what a keydown means. Esc turns the extension off, except while typing (in the page or in our panels),
 * while one of our dropdowns/dialogs is open, or while a GIF is about to be recorded (Esc calls it off), is
 * recorded (Esc stops and saves it) or is built.
 * Events from the shadow root reach the document retargeted to the host, so the composed path is what counts.
 */
export function getEscapeAction(event: KeyboardEvent, context: EscapeContext): EscapeAction {
  if (event.key !== "Escape") return EscapeAction.IGNORE;
  // A scenario pressing Esc on the page (key press step) must not switch the extension off mid-playback
  if (!event.isTrusted) return EscapeAction.IGNORE;
  // A held key must not turn the extension off as soon as the GIF it stopped is saved
  if (event.repeat) return EscapeAction.IGNORE;

  const path = event.composedPath();
  const inOurUi = path.includes(context.shadowHost);
  // While recording, Esc on the page (closing the page's own dialog...) is a step of the scenario
  if (context.isRecordingSteps && !inOurUi) return EscapeAction.IGNORE;
  const target = path[0] instanceof HTMLElement ? path[0] : null;
  if (target && (target.isContentEditable || TEXT_ENTRY_TAGS.includes(target.tagName))) return EscapeAction.IGNORE;

  // The extension's UI is hidden while it records, so this wins over a page that cancels Esc
  if (context.gifPhase === GifRecorderPhase.RECORDING || context.isGifStartPending) return EscapeAction.STOP_GIF;
  if (context.gifPhase === GifRecorderPhase.SAVING) return EscapeAction.SWALLOW;

  if (event.defaultPrevented) return EscapeAction.IGNORE;
  // Inside our UI, Esc first closes the open dropdown / dialog / menu
  if (inOurUi && path.some(isOverlayNode)) return EscapeAction.IGNORE;
  return EscapeAction.DEACTIVATE;
}
