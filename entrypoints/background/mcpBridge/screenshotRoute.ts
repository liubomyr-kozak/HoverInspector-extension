/** How take_screenshot gets the pixels of a tab */
export enum ScreenshotRoute {
  /** The tab is in front: chrome.tabs.captureVisibleTab */
  VISIBLE = "visible",
  /** A background tab, captured where it is through chrome.debugger: the user's tab stays in front */
  DEBUGGER = "debugger",
  /** A background tab is brought to the front first */
  ACTIVATE = "activate",
  /** A background tab, and the caller said not to switch: nothing can capture it */
  REFUSE = "refuse",
}

export interface ScreenshotRouteInput {
  tabActive: boolean;
  /** The caller's activate flag: undefined when not given */
  activate: boolean | undefined;
  /** The user allowed "Record GIFs in background tabs" (the debugger permission) */
  debuggerAllowed: boolean;
}

/**
 * A background tab is captured in place when the debugger is allowed, unless the caller asks for activate: true;
 * without the debugger it is switched to, unless the caller says activate: false.
 */
export function chooseScreenshotRoute({ tabActive, activate, debuggerAllowed }: ScreenshotRouteInput): ScreenshotRoute {
  if (tabActive) return ScreenshotRoute.VISIBLE;
  if (activate === true) return ScreenshotRoute.ACTIVATE;
  if (debuggerAllowed) return ScreenshotRoute.DEBUGGER;
  return activate === false ? ScreenshotRoute.REFUSE : ScreenshotRoute.ACTIVATE;
}
