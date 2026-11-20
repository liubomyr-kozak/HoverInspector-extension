import { createContext, useContext } from "react";

/** Container ids used before every tool had its own window. */
export const SHARED_HEADER_CONTAINER_ID = "popup-header-container";
export const SHARED_FOOTER_CONTAINER_ID = "hover-inspector-popup-footer-container";

export interface PopupWindowContainers {
  headerContainerId: string;
  footerContainerId: string;
}

/** DOM ids of the header and footer areas of one tool's window. */
export const getPopupWindowContainers = (toolId: string): PopupWindowContainers => ({
  headerContainerId: `${SHARED_HEADER_CONTAINER_ID}-${toolId}`,
  footerContainerId: `${SHARED_FOOTER_CONTAINER_ID}-${toolId}`,
});

const PopupWindowContext = createContext<PopupWindowContainers>({
  headerContainerId: SHARED_HEADER_CONTAINER_ID,
  footerContainerId: SHARED_FOOTER_CONTAINER_ID,
});

export const PopupWindowProvider = PopupWindowContext.Provider;

/** Where the header and footer portals of the calling tool must render: the tool's own window. */
export const usePopupWindowContainers = (): PopupWindowContainers => useContext(PopupWindowContext);
