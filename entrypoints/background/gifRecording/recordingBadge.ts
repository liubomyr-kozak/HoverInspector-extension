import { browser } from "wxt/browser";
import { sendMessage } from "@entrypoints/features/extension/messaging";
import { HOVER_INSPECTOR_STOP_GIF } from "@entrypoints/shared/globalEvents";
import { withTimeout } from "@entrypoints/shared/gifRecording/timeout";
import { tokens } from "@entrypoints/shared/styles/tokens";
import { requestStopForTab } from "./stopRequest";

/**
 * The toolbar icon is the Stop button of a GIF recording (the extension's own UI is hidden meanwhile): the icon of
 * the recording tab shows "REC". The badge text is also what a click is routed by. The browser keeps it per tab,
 * also while the service worker is stopped, and drops it when the tab loads another page or closes; a page that
 * goes on recording sets it again.
 */

export const RECORDING_BADGE_TEXT = "REC";
export const RECORDING_BADGE_TITLE = "Stop recording and save the GIF";
/** A tab that has not answered a click by then is treated as unreachable */
export const STOP_ANSWER_TIMEOUT_MS = 1000;

export async function setRecordingBadge(tabId: number, on: boolean): Promise<void> {
  const action = browser.action;
  if (!action?.setBadgeText) return;
  const manifest = browser.runtime.getManifest();
  // Issued without awaiting in between, so two quick changes are applied in the order they were asked for
  await Promise.all([
    on ? action.setBadgeBackgroundColor({ tabId, color: tokens.color.danger }) : undefined,
    // Not in every browser
    on ? action.setBadgeTextColor?.({ tabId, color: tokens.color.surface }) : undefined,
    action.setBadgeText({ tabId, text: on ? RECORDING_BADGE_TEXT : "" }),
    action.setTitle({ tabId, title: on ? RECORDING_BADGE_TITLE : (manifest.action?.default_title ?? manifest.name) }),
  ]);
}

async function askToStop(tabId: number): Promise<boolean> {
  try {
    const answer = await withTimeout(
      sendMessage(HOVER_INSPECTOR_STOP_GIF, null, { tabId, frameId: 0 }),
      STOP_ANSWER_TIMEOUT_MS,
      null,
    );
    return answer?.handled === true;
  } catch (error) {
    console.warn("GIF recording: the tab did not take the toolbar click", error);
    return false;
  }
}

/**
 * A click on the icon of a tab that records. Resolves to false when the click has to be handled as usual.
 *
 * The tab records when its icon says "REC" or the background holds a recording of it (the browser drops the badge on
 * navigation, before the new page has taken the recording over). The request to stop is stored first and the page is
 * asked second, so a page that goes on with the recording later still learns of it, whatever the order of events.
 * When the page cannot take the click, the first click is still the Stop: the recording is saved by the page that
 * goes on with it. The next click is handled as usual, so a tab where no page ever can does not trap the user, and
 * so is a click that turns the extension on.
 */
export async function stopRecordingFromToolbar(tabId: number, extensionOn: boolean): Promise<boolean> {
  try {
    const marked = (await browser.action?.getBadgeText?.({ tabId })) === RECORDING_BADGE_TEXT;
    const request = await requestStopForTab(tabId).catch((error) => {
      console.warn("GIF recording: the stop request could not be stored", error);
      return null;
    });
    if (!marked && !request) return false;
    if (await askToStop(tabId)) return true;
    await setRecordingBadge(tabId, false);
    return !!request && !request.alreadyRequested && extensionOn;
  } catch (error) {
    console.warn("GIF recording: the toolbar click could not be checked", error);
    return false;
  }
}
