import { HOVER_INSPECTOR_HOST_TAG, REPLAY_CUE_ATTRIBUTE } from "./hiddenUi";
import { isGifRecordingActive } from "./client";
import { GifCueMessage, parseGifCueMessage } from "./cueMessages";
import { waitForPaint } from "./waitForPaint";

/** The cue comes back by itself if the message that ends the screenshot never arrives */
export const CUE_HIDE_LIMIT_MS = 2000;

const findCue = () => document.querySelector(HOVER_INSPECTOR_HOST_TAG)?.shadowRoot?.querySelector<HTMLElement>(`[${REPLAY_CUE_ATTRIBUTE}]`) ?? null;

let restoreTimer: ReturnType<typeof setTimeout> | undefined;

/** Shows the cue again after a screenshot */
export function showReplayCue(): void {
  if (restoreTimer !== undefined) clearTimeout(restoreTimer);
  restoreTimer = undefined;
  findCue()?.style.removeProperty("display");
}

/** Takes the cue off the screen and resolves once that is painted, so the screenshot that follows has no cue */
export async function hideReplayCueForCapture(): Promise<void> {
  const cue = findCue();
  if (!cue) return;
  cue.style.setProperty("display", "none", "important");
  if (restoreTimer !== undefined) clearTimeout(restoreTimer);
  restoreTimer = setTimeout(showReplayCue, CUE_HIDE_LIMIT_MS);
  await waitForPaint();
}

/**
 * Answers the background's cue messages. Only the extension's own background is listened to, and only while this
 * tab records a GIF. Returns the function that removes the listener.
 */
export function listenForGifCueMessages(): () => void {
  const listener = (message: unknown, sender: chrome.runtime.MessageSender, sendResponse: (response: unknown) => void): boolean => {
    const type = parseGifCueMessage(message);
    if (type === null || sender.id !== chrome.runtime.id) return false;
    if (type === GifCueMessage.HIDE) {
      if (!isGifRecordingActive()) return false;
      void hideReplayCueForCapture().then(() => sendResponse({ ok: true }));
      return true;
    }
    showReplayCue();
    sendResponse({ ok: true });
    return false;
  };
  chrome.runtime.onMessage.addListener(listener);
  return () => chrome.runtime.onMessage.removeListener(listener);
}
