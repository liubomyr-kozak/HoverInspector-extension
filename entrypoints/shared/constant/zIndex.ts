export const ZINDEX_RULER_WRAPPER_LABEL = 101;
export const ZINDEX_RULER_WRAPPER = 100;

export const ZINDEX_INSPECTOR_ELEMENT_TOOLTIP = 1200;
export const ZINDEX_LAUNCHER_CONTAINER = 1100;
export const ZINDEX_MODAL = 1000;
// The tool window the user touched last, above the other tool windows; below the launcher
export const ZINDEX_MODAL_FRONT = ZINDEX_MODAL + 1;
export const ZINDEX_POPUP_WRAPPER = 999; // should be less then ZINDEX_MODAL
export const ZINDEX_HOVERED_ELEMENT_BORDER = 998; // should be less then ZINDEX_MODAL
// The replay pointer sits above the page and below every panel and menu of the extension
export const ZINDEX_REPLAY_CUE = 997;
// An AI agent's boxes and labels (annotate MCP tool): above the page, below the replay pointer and the panels
export const ZINDEX_AGENT_ANNOTATIONS = 996;
