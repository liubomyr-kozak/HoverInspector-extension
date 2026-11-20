import React from "react";
import { useSelector } from "react-redux";
import { MinimizedLauncher } from "../MinimizedLauncher/MinimizedLauncher";
import Launcher from "../Launcher/Launcher";
import { PopupContainer } from "../PopupContainer/PopupContainer";
import { ElementDetailsPopup } from "../PopupContainer/CSSSnapshotInspector/components/ElementDetailsPopup";
import { NoteFormPopup } from "../PopupContainer/PageNotes/components/NoteFormPopup";
import AutomationUserActionsHandler from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/AutomationUserActionsHandler.tsx";
import { selectRecording } from "@entrypoints/content/store/automation/automation.slice";
import { LiveWatcher } from "@entrypoints/content/modules/PopupContainer/LiveWatch/LiveWatcher";
import { useLiveWatchMinimized } from "@entrypoints/content/modules/PopupContainer/LiveWatch/store";
import { BodyPortal } from "@entrypoints/shared/components/BodyPortal";

export const LauncherManager: React.FC = () => {
  const { minimizedFeatures = [] } = useSelector((state: any) => state?.app);
  const recording = useSelector(selectRecording);
  const liveWatchMinimized = useLiveWatchMinimized();
  // Calculate isMinimized from the minimized tools - no separate source of truth
  const isMinimized = minimizedFeatures.length > 0 || liveWatchMinimized;

  return (
    <>
      {/* Show either regular launcher or minimized main launcher */}
      {isMinimized ? <MinimizedLauncher /> : <Launcher />}
      <PopupContainer />
      {recording && <AutomationUserActionsHandler />}
      <LiveWatcher />

      {/* ElementDetailsPopup rendered at same level as PopupContainer, outside container constraints */}
      <ElementDetailsPopup />

      {/* NoteFormPopup rendered at same level as PopupContainer, outside container constraints */}

      {/*<BodyPortal containerId="hover-inspector-porta-note-form">*/}
      <NoteFormPopup />
      {/*</BodyPortal>*/}
    </>
  );
};
