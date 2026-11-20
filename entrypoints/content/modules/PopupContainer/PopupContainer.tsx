import React, { JSX, useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  onChangeFeaturePopupPosition,
  onChangeLauncherIconOrder,
  onCloseFeaturePopup,
} from "@entrypoints/content/store/app/saga-action/app.saga.action";
import type { RootState } from "@entrypoints/content/store/createStore";
import { FloatingModal } from "@entrypoints/shared/components/FloatingModal/FloatingModal";
import { ElementInspectorPopup } from "@entrypoints/content/modules/PopupContainer/ElementInspectorPopup";
import {
  getPopupWindowContainers,
  PopupWindowProvider,
} from "@entrypoints/content/modules/PopupContainer/PopupWindowContext";
import { resolvePopupRect } from "@entrypoints/shared/utils/popupWindowLayout";
import { ZINDEX_MODAL, ZINDEX_MODAL_FRONT } from "@entrypoints/shared/constant/zIndex";
import {
  ANALYZE_PAGE,
  AUTOMATION,
  CONVERT_TOOLS,
  CSS_SNAPSHOT,
  INSPECTOR,
  PICKER,
  POPUP_SUPPORT_TOOLS,
  RULER,
} from "@entrypoints/content/modules/Launcher/LauncherIcons.ts";
import { UnitConverter } from "@entrypoints/content/modules/PopupContainer/UnitConverter.tsx";
import ColorPicker from "@entrypoints/content/modules/PopupContainer/ColorPicker.tsx";
import AnalyzePageUI from "@entrypoints/content/modules/PopupContainer/AnalyzePageUI.tsx";
import { AutomationScenarios } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/AutomationScenarios.tsx";
import { CSSSnapshotInspector } from "@entrypoints/content/modules/PopupContainer/CSSSnapshotInspector/CSSSnapshotInspector.tsx";
import { HighlightOverlayProvider } from "@entrypoints/shared/components/HighlightOverlay/HighlightOverlayContext.tsx";
import {
  FeatureContainer,
  FooterContainer,
  HeaderContainer,
  ButtonsContainer,
  HeaderButtonsContainer,
} from "@entrypoints/content/modules/PopupContainer/PopupContainer.styled.ts";
import ViewportInfo from "@entrypoints/content/modules/PopupContainer/ViewportInfo.tsx";
import { ModalOverlayModal } from "@entrypoints/shared/components/FloatingModal/FloatingModal.styled.ts";

// Smallest size at which every tool panel is still usable (older versions allowed shrinking to 10px)
const MIN_PANEL_WIDTH = 320;
const MIN_PANEL_HEIGHT = 260;

// POPUP_SUPPORT_TOOLS mandatory updated this list
const COMPONENT_MAP: Record<string, JSX.Element> = {
  [INSPECTOR.id]: <ElementInspectorPopup />,
  [CONVERT_TOOLS.id]: <UnitConverter />,
  [PICKER.id]: <ColorPicker />,
  [RULER.id]: <ViewportInfo />,
  [ANALYZE_PAGE.id]: <AnalyzePageUI />,
  [AUTOMATION.id]: <AutomationScenarios />,
  [CSS_SNAPSHOT.id]: <CSSSnapshotInspector />,
};

interface ToolWindowProps {
  toolId: string;
  /** Position among the open windows, used to offset a window that has no saved place yet */
  stackIndex: number;
  isFront: boolean;
  onActivate: (toolId: string) => void;
}

/** One tool in its own floating window, with its own header, footer, position and size. */
function ToolWindow({ toolId, stackIndex, isFront, onActivate }: ToolWindowProps) {
  const dispatch = useDispatch();
  const featurePopupPosition = useSelector((state: RootState) => state.app.featurePopupPosition);
  const featurePopupPositions = useSelector((state: RootState) => state.app.featurePopupPositions);
  const containers = useMemo(() => getPopupWindowContainers(toolId), [toolId]);
  const rect = resolvePopupRect(featurePopupPositions, featurePopupPosition, toolId, stackIndex);

  return (
    <PopupWindowProvider value={containers}>
      <FloatingModal
        open
        title={
          <HeaderContainer>
            <HeaderButtonsContainer id={containers.headerContainerId} />
          </HeaderContainer>
        }
        minWidth={MIN_PANEL_WIDTH}
        minHeight={MIN_PANEL_HEIGHT}
        initialHeight={rect.height}
        initialWidth={rect.width}
        initialX={rect.x}
        initialY={rect.y}
        zIndex={isFront ? ZINDEX_MODAL_FRONT : ZINDEX_MODAL}
        onActivate={() => onActivate(toolId)}
        onModalStateChange={(position) => dispatch(onChangeFeaturePopupPosition.getPayload({ id: toolId, position }))}
        onCancel={() => dispatch(onCloseFeaturePopup.getPayload(toolId))}
        footer={
          <FooterContainer>
            <ButtonsContainer id={containers.footerContainerId} />
          </FooterContainer>
        }
      >
        <ModalOverlayModal>
          <FeatureContainer>{COMPONENT_MAP[toolId]}</FeatureContainer>
        </ModalOverlayModal>
      </FloatingModal>
    </PopupWindowProvider>
  );
}

export function PopupContainer() {
  const dispatch = useDispatch();

  const { activeIcons = [], iconOrder: iconOrderStorage } = useSelector((state: RootState) => state.app.launcher);
  const [lastTouchedId, setLastTouchedId] = useState<string | null>(null);

  // Tools added in a newer version go to the end of the user's saved order
  const iconOrder = useMemo(() => {
    if (!iconOrderStorage?.length) return POPUP_SUPPORT_TOOLS;
    const missingElements = POPUP_SUPPORT_TOOLS.filter((id) => !iconOrderStorage.includes(id));
    return missingElements.length ? [...iconOrderStorage, ...missingElements] : iconOrderStorage;
  }, [iconOrderStorage]);

  useEffect(() => {
    if (iconOrderStorage?.length && iconOrder !== iconOrderStorage) {
      dispatch(onChangeLauncherIconOrder.getPayload(iconOrder));
    }
  }, [iconOrder, iconOrderStorage]);

  // Open order (not toolbar order), so a window that stays open keeps its place when another one opens.
  // Tools that were removed may still be in a saved active list
  const windowIds = useMemo<string[]>(() => activeIcons.filter((id: string) => COMPONENT_MAP[id]), [activeIcons]);
  const frontId = lastTouchedId && windowIds.includes(lastTouchedId) ? lastTouchedId : windowIds[windowIds.length - 1];

  return (
    <>
      {windowIds.map((id, index) => (
        <ToolWindow
          key={id}
          toolId={id}
          stackIndex={index}
          // A lone window keeps the base z-index so it stays level with the other floating panels
          isFront={windowIds.length > 1 && id === frontId}
          onActivate={setLastTouchedId}
        />
      ))}
    </>
  );
}
