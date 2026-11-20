import { BACKGROUND_GIF_KEY } from "@entrypoints/core/constants/gifRecording";

/**
 * Screenshots through the DevTools protocol (chrome.debugger). Unlike chrome.tabs.captureVisibleTab, it renders a
 * tab that is in the background or in a minimised window, so a recording keeps its frames while the user works
 * elsewhere. Chromium builds carry the "debugger" permission (Chrome does not allow it as an optional one); it is only
 * used while the user's "Record GIFs in background tabs" setting is on. Otherwise the caller uses captureVisibleTab.
 */

const PROTOCOL_VERSION = "1.3";
/** A screenshot that takes longer has hung (a crashed or discarded tab); the frame is then counted as failed */
const SCREENSHOT_TIMEOUT_MS = 5000;

/** Tabs this worker attached to. Lost when the worker restarts; attach() then treats "already attached" as ours. */
const attachedTabs = new Set<number>();
/** Tabs where the user closed the "started debugging this browser" bar: no new attach until the recording ends */
const refusedTabs = new Set<number>();

const isScreenshotResult = (value: unknown): value is { data: string } =>
  typeof value === "object" && value !== null && "data" in value && typeof value.data === "string";

/** Firefox and Safari builds have no chrome.debugger */
const hasDebuggerApi = () => typeof chrome !== "undefined" && typeof chrome.debugger !== "undefined";

/** True when this browser has chrome.debugger and the user turned on "Record GIFs in background tabs" */
export async function canUseDebugger(): Promise<boolean> {
  if (!hasDebuggerApi()) return false;
  try {
    const stored = await chrome.storage.local.get(BACKGROUND_GIF_KEY);
    return stored[BACKGROUND_GIF_KEY] === true;
  } catch (error) {
    console.warn("GIF recording: the background-tab setting could not be read, it counts as off", error);
    return false;
  }
}

/** Debugger capture for this tab: allowed, and not turned down by the user during this recording */
export async function debuggerUsableFor(tabId: number): Promise<boolean> {
  return !refusedTabs.has(tabId) && (await canUseDebugger());
}

export async function attachDebugger(tabId: number): Promise<void> {
  if (attachedTabs.has(tabId)) return;
  watchDebuggerDetach();
  try {
    await chrome.debugger.attach({ tabId }, PROTOCOL_VERSION);
  } catch (error) {
    // After a worker restart the old session is still there; anything else (DevTools of another extension) is a failure
    if (!String(error).includes("already attached")) throw error;
  }
  attachedTabs.add(tabId);
}

/** Ends the debugging session of a tab, if any, and forgets that the user closed its bar */
export async function detachDebugger(tabId: number): Promise<void> {
  refusedTabs.delete(tabId);
  if (!attachedTabs.delete(tabId) || !hasDebuggerApi()) return;
  // The tab may already be closed or detached: nothing is left to clean up then
  await chrome.debugger.detach({ tabId }).catch(() => undefined);
}

/** The visible part of the tab as a PNG data URL, whether or not the tab is in front */
export async function captureWithDebugger(tabId: number): Promise<string> {
  await attachDebugger(tabId);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Debugger screenshot timed out")), SCREENSHOT_TIMEOUT_MS);
  });
  try {
    // PNG: JPEG blurs small text, and the GIF palette is built from these pixels
    const result: unknown = await Promise.race([
      chrome.debugger.sendCommand({ tabId }, "Page.captureScreenshot", { format: "png" }),
      timeout,
    ]);
    if (!isScreenshotResult(result)) throw new Error("Debugger screenshot returned no image");
    return `data:image/png;base64,${result.data}`;
  } finally {
    clearTimeout(timer);
  }
}

let watchingDetach = false;

/**
 * The browser ends a session itself when the tab closes, DevTools takes over or the user closes the bar. Added on the
 * first attach: before the permission is granted chrome.debugger does not exist.
 */
function watchDebuggerDetach(): void {
  if (watchingDetach) return;
  watchingDetach = true;
  chrome.debugger.onDetach.addListener((source, reason) => {
    if (source.tabId === undefined) return;
    attachedTabs.delete(source.tabId);
    // The user said no to debugging this tab: the rest of the recording uses the visible-tab capture
    if (reason === "canceled_by_user") refusedTabs.add(source.tabId);
  });
}

/** Ends the debugging sessions of tabs no recording uses any more (finished, cancelled, moved to another tab) */
export async function detachUnusedDebuggers(tabsInUse: ReadonlySet<number>): Promise<void> {
  // A new recording in a tab where the user once closed the bar may ask again
  for (const tabId of refusedTabs) if (!tabsInUse.has(tabId)) refusedTabs.delete(tabId);
  await Promise.all([...attachedTabs].filter((tabId) => !tabsInUse.has(tabId)).map((tabId) => detachDebugger(tabId)));
}

/**
 * One screenshot of a tab that may be in the background (MCP take_screenshot). A tab a recording already debugs keeps
 * its session; otherwise the session ends right after the shot, so the "started debugging" bar only flashes.
 */
export async function captureTabOnceWithDebugger(tabId: number): Promise<string> {
  const keep = attachedTabs.has(tabId);
  try {
    return await captureWithDebugger(tabId);
  } finally {
    if (!keep) await detachDebugger(tabId);
  }
}
