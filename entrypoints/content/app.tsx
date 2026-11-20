import React, { useMemo, useEffect } from "react";
import { EmotionShadowRoot } from "./components/EmotionShadowRoot";
import { StyleSheetManager } from "styled-components";
import { StyleProvider } from "@ant-design/cssinjs";
import { ConfigProvider } from "antd";
import { toast, ToastContainer } from "react-toastify";
import toastifyStyles from "react-toastify/dist/ReactToastify.css?inline";

import AppController from "./modules/AppController/AppController.tsx";
import { LauncherManager } from "./modules/LauncherManager/LauncherManager.tsx";

import { FloatingModalProvider } from "@entrypoints/shared/components/FloatingModal/FloatingModalProvider";

import { useSelector, useDispatch } from "react-redux";
import {
  loadScenariosWatcher,
  loadSchedulesWatcher,
  loadTriggersWatcher,
  resumeExecutionWatcher,
} from "@entrypoints/content/store/automation/automation.saga.action";
import { ElementInspector } from "@entrypoints/content/modules/ElementInspector";
import { INSPECTOR, POPUP_SUPPORT_TOOLS, RULER } from "@entrypoints/content/modules/Launcher/LauncherIcons";
import { ViewportRuler } from "@entrypoints/content/modules/PopupContainer/ViewportRuler";
import NotificationManager from "@entrypoints/content/modules/NotificationManager/NotificationManager.tsx";
import { TriggerScenarioEvaluator } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/components/TriggerForm/TriggerScenarioEvaluator.tsx";
import { ScheduleMonitor } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/components/ScheduleMonitor.tsx";
import { HighlightOverlayProvider } from "@entrypoints/shared/components/HighlightOverlay/HighlightOverlayContext.tsx";
import { antdTheme } from "@entrypoints/shared/styles/tokens";
import { resumeManualRecording } from "@entrypoints/shared/gifRecording/manualRecorder";
import { finishInterruptedDraftGif } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/gifRecording/draftRunMarker.ts";
import { resumeAgentRecording } from "@entrypoints/content/mcp/agentRecording";
import { stopActiveGifRecording } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/gifRecording/stopActiveGifRecording.ts";
import { selectAppActive } from "@entrypoints/content/store/app/app.slice.ts";
import { VisibleNotesProvider } from "@entrypoints/content/modules/PopupContainer/PageNotes/VisibleNotesProvider/VisibleNotesProvider.tsx";

// import appStyles from "./app.css?inline";

export const App = ({ shadowRoot }) => {
  const dispatch = useDispatch();
  const { activeIcons = [] } = useSelector((state: any) => state?.app.launcher);

  const isPopupActive = useMemo(() => {
    return POPUP_SUPPORT_TOOLS.some((id) => activeIcons.includes(id));
  }, [activeIcons]);

  // Load schedule, scenario, and trigger data on app initialization for ScheduleMonitor and TriggerScenarioEvaluator
  useEffect(() => {
    dispatch(loadScenariosWatcher.getPayload());
    dispatch(loadSchedulesWatcher.getPayload());
    dispatch(loadTriggersWatcher.getPayload());
    // Continue a scenario that was playing when this page was loaded (navigation, new tab)
    dispatch(resumeExecutionWatcher.getPayload());
    // Keep recording the user's clicks as a GIF when the page changed under a running manual recording
    void resumeManualRecording();
    // A draft GIF run that left its page is ended here
    void finishInterruptedDraftGif();
    // An AI agent's GIF recording of this tab goes on on the new page
    void resumeAgentRecording();
  }, [dispatch]);

  // Turning the extension off stops a GIF recording and saves what was captured: the extension's own Stop buttons
  // are hidden while it records. A toolbar click during a recording only stops it (see stopGifFromToolbar).
  const appActive = useSelector(selectAppActive);
  useEffect(() => {
    if (appActive) return;
    // The toasts on screen go with the UI; only what happens from now on (the saved GIF) is shown
    toast.dismiss();
    void stopActiveGifRecording();
  }, [appActive]);

  // Inject react-toastify CSS into shadow DOM
  useEffect(() => {
    if (shadowRoot && toastifyStyles) {
      // Check if styles are already injected
      const existingStyle = shadowRoot.querySelector("#react-toastify-styles");
      if (!existingStyle) {
        const styleElement = document.createElement("style");
        styleElement.id = "react-toastify-styles";
        // `:root` never matches inside a shadow root; the toast colour variables have to sit on the host
        styleElement.textContent = toastifyStyles.replace(/:root\b/g, ":host");
        shadowRoot.appendChild(styleElement);
      }
    }
  }, [shadowRoot]);

  // antd overlays (selects, popovers, dropdowns) default to document.body, where the page's CSS
  // applies and the shadow root's antd styles don't; keep them inside the UI
  const getPopupContainer = React.useCallback(
    () => (shadowRoot?.querySelector("body") as HTMLElement) || (shadowRoot as unknown as HTMLElement),
    [shadowRoot],
  );

  return (
    <StyleSheetManager target={shadowRoot}>
      <StyleProvider container={shadowRoot}>
        <ConfigProvider getPopupContainer={getPopupContainer} theme={antdTheme}>
          <EmotionShadowRoot shadowRoot={shadowRoot}>
            <AppController>
              <HighlightOverlayProvider>
                <FloatingModalProvider>
                  <VisibleNotesProvider>
                    <NotificationManager />
                    <TriggerScenarioEvaluator />
                    <ScheduleMonitor />
                    {activeIcons.includes(INSPECTOR.id) && <ElementInspector />}
                    {activeIcons.includes(RULER.id) && <ViewportRuler />}
                    <LauncherManager />
                  </VisibleNotesProvider>
                </FloatingModalProvider>
              </HighlightOverlayProvider>
            </AppController>
            {/* Outside AppController: a GIF saved because the extension was turned off must still be announced */}
            <ToastContainer
              position="top-center"
              autoClose={5000}
              hideProgressBar={false}
              newestOnTop={false}
              closeOnClick={true}
              rtl={false}
              pauseOnFocusLoss={true}
              draggable={true}
              pauseOnHover={true}
              theme="light"
              style={{
                zIndex: 9999999,
              }}
            />
          </EmotionShadowRoot>
        </ConfigProvider>
      </StyleProvider>
    </StyleSheetManager>
  );
};
