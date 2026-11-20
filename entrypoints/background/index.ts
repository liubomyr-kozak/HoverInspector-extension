import ExtensionLoader from "@entrypoints/core/services/ExtensionLoader.ts";
import { Ext } from "@entrypoints/features/extension/Ext";

import { skipTab } from "./shared/utils.ts";
import { actionsContextSlice } from "./store/backgroundSlice.ts";
import { appBackgroundSlice } from "./store/appBackgroundSlice.ts";
import { handleAutomationTabPort, registerAutomationTabListeners } from "./automationTabs.ts";
import { registerFrameAgentRelay } from "./frameAgentRelay.ts";
import { registerLiveWatchCapture } from "./liveWatchCapture.ts";
import { registerMcpBridge } from "./mcpBridge/bridgeConnection";
import { registerAgentTab } from "./mcpBridge/agentTab";
import { registerPageCapture } from "./pageCapture";
import { registerBackupActions } from "./backup/actions";
import { registerBackupAutoSave } from "./backup/autoSave";
import { registerGifRecording } from "./gifRecording/register";
import { stopRecordingFromToolbar } from "./gifRecording/recordingBadge";
import { registerDevReload } from "./devReload";

let lastBrowserAction;

export default defineBackground({
  /**
   * This is the main entry point for the background script.
   */
  main() {
    // Ext.events.register();
    //

    actionsContextSlice.initMiddleware();
    appBackgroundSlice.initMiddleware();
    ExtensionLoader.init();

    browser.action.onClicked.addListener(async (tab) => {
      const checkTwiceClick = lastBrowserAction && Date.now() - lastBrowserAction < 10;
      if (checkTwiceClick) {
        // fix bug in Chrome Version 49.0.2623.87
        // that triggers browserAction.onClicked twice
        // when called from shortcut _execute_browser_action
        return;
      }

      lastBrowserAction = Date.now();

      await Ext.session.ready;

      // While the tab records a GIF its icon is the Stop button, and the extension stays on
      if (tab.id !== undefined && (await stopRecordingFromToolbar(tab.id, Ext.session.isActive(tab.id)))) return;

      // A tab that is still loading can be activated: the script is injected once the document is idle
      if (skipTab(tab, { allowLoading: true })) {
        return;
      }

      if (Ext.session.isActive(tab.id as number)) {
        await Ext.session.deactivate(tab.id as number);
      } else {
        await Ext.session.activate(tab.id as number);
      }
    });

    // browser.runtime and chrome.runtime are the same object in Chrome, so one listener handles every port
    chrome.runtime.onConnect.addListener(function (port) {
      if (handleAutomationTabPort(port)) return;
      if (!port.sender?.tab?.id) return;

      Ext.session.initializePort(port);
    });

    chrome.tabs.onRemoved.addListener((tabId) => {
      if (Ext.session.isActive(tabId)) {
        Ext.session.clear(tabId);
      }
    });

    // Prerendered or instant pages swap in a new tab id; carry the active state over to it
    chrome.tabs.onReplaced?.addListener(async (addedTabId, removedTabId) => {
      await Ext.session.ready;
      if (!Ext.session.isActive(removedTabId)) return;
      Ext.session.clear(removedTabId);
      try {
        await Ext.session.activate(addedTabId);
      } catch (error) {
        console.warn("Could not re-activate replaced tab", error);
      }
    });

    browser.runtime.onSuspend.addListener(() => {
      for (const [tabId] of Ext.session.getActivePorts()) {
        Ext.session.deactivate(tabId);
      }
    });

    registerAutomationTabListeners();
    registerFrameAgentRelay();
    registerLiveWatchCapture();
    registerMcpBridge();
    registerPageCapture();
    registerAgentTab();
    registerBackupActions();
    registerBackupAutoSave();
    registerGifRecording();
    registerDevReload();

    const debounceMap: Record<number, NodeJS.Timeout> = {};

    /**
     * Listener for tab updates, specifically when a tab begins loading.
     * Listens for tab updates, in particular when a tab starts loading
     * or the user reloads the page (Cmd+R).
     *
     * @param tabId - The ID of the updated tab.
     * @param changeInfo - An object containing information about the tab update.
     */
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (changeInfo.status === "loading") {
        if (debounceMap[tabId]) {
          clearTimeout(debounceMap[tabId]);
        }

        debounceMap[tabId] = setTimeout(async () => {
          delete debounceMap[tabId];

          await Ext.session.ready;
          if (Ext.session.isActive(tabId)) {
            Ext.session.activate(tabId);
          }
          // This delay seems to be enough: the "loading" status can fire several times.
          // With this timeout the injection works, because the first script has time to initialise
          // and the code is not injected a second time.
        }, 700);
      }
    });
  },
});
