import { browser, type Browser } from "wxt/browser";

import { Ext } from "@entrypoints/features/extension/Ext";
import { sendMessage } from "@entrypoints/features/extension/messaging";
import { HOVER_INSPECTOR_MCP_CALL } from "@entrypoints/shared/globalEvents";
import { errorMessage } from "@entrypoints/core/mcp/protocol";
import { ContentMethod, type BridgeParams, type ScreenshotUiHidden } from "@entrypoints/core/mcp/types";
import { withTimeout } from "@entrypoints/shared/gifRecording/timeout";

import { canUseDebugger, captureTabOnceWithDebugger } from "../gifRecording/debuggerCapture";
import { skipTab } from "../shared/utils";
import { optionalBoolean, optionalTabId } from "./params";
import { ScreenshotRoute, chooseScreenshotRoute } from "./screenshotRoute";
import { stampScreenshotLogo } from "./screenshotLogo";

/** The content script registers its listeners right after injection; give it this long to answer */
const CONTENT_RETRY_DELAY_MS = 250;
const CONTENT_RETRIES = 12;
/** A tab switched to for a screenshot needs a moment to paint */
const TAB_SWITCH_PAINT_MS = 350;
/** Hiding the UI for a screenshot takes two frames; a page that does not answer by then is captured as it is */
const PAGE_ANSWER_MS = 1500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface TabSummary {
  tabId: number;
  windowId: number;
  active: boolean;
  title: string;
  url: string;
  /** Hover Inspector is switched on in this tab */
  inspectorActive: boolean;
}

/** Every tab the extension can work in (not chrome:// pages, the new tab page or the web store) */
export async function listTabs(): Promise<TabSummary[]> {
  await Ext.session.ready;
  const tabs = await browser.tabs.query({});
  return tabs
    .filter((tab) => !skipTab(tab, { allowLoading: true }))
    .map((tab) => ({
      tabId: tab.id as number,
      windowId: tab.windowId,
      active: tab.active,
      title: tab.title || "",
      url: tab.url || "",
      inspectorActive: Ext.session.isActive(tab.id as number),
    }));
}

/** The requested tab, or the active tab of the window the user last focused */
export async function resolveTab(params: BridgeParams): Promise<Browser.tabs.Tab> {
  const tabId = optionalTabId(params);
  if (tabId !== undefined) return browser.tabs.get(tabId);
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) throw new Error("No active tab. Pass tabId (see list_tabs).");
  return tab;
}

/** One direct request to the page, without switching Hover Inspector on: null when the page does not answer */
async function askPage(tabId: number, method: ContentMethod): Promise<unknown> {
  try {
    const answer = await withTimeout(sendMessage(HOVER_INSPECTOR_MCP_CALL, { method, params: {} }, tabId), PAGE_ANSWER_MS, null);
    return answer?.ok ? answer.result : null;
  } catch {
    // No content script in the tab: there is no extension UI to hide either
    return null;
  }
}

const isUiHidden = (value: unknown): value is ScreenshotUiHidden =>
  typeof value === "object" &&
  value !== null &&
  (value as ScreenshotUiHidden).hidden === true &&
  typeof (value as ScreenshotUiHidden).viewportWidth === "number";

/**
 * Captures the visible part of the tab like a GIF frame: the extension's UI (panel, launcher, replay pointer) is
 * hidden for the moment of the capture, an AI agent's annotations stay, and the logo is drawn in the corner
 * unless the user hides it on GIFs.
 */
export async function takeScreenshot(params: BridgeParams) {
  const tab = await resolveTab(params);
  if (tab.id === undefined) throw new Error("This tab cannot be captured");
  const tabId = tab.id;
  const route = chooseScreenshotRoute({
    tabActive: tab.active,
    activate: optionalBoolean(params, "activate"),
    debuggerAllowed: !tab.active && (await canUseDebugger()),
  });
  if (route === ScreenshotRoute.REFUSE) {
    throw new Error(
      'The tab is in the background. Call again with activate: true, or ask the user to turn on "Record GIFs in background tabs".',
    );
  }
  if (route === ScreenshotRoute.ACTIVATE) {
    await browser.tabs.update(tabId, { active: true });
    await wait(TAB_SWITCH_PAINT_MS);
  }

  await Ext.session.ready;
  // Where Hover Inspector is off it shows nothing: the page is not asked, so the call never switches it on
  const hideUi = optionalBoolean(params, "hideExtensionUi") !== false && Ext.session.isActive(tabId);
  const hidden = hideUi ? await askPage(tabId, ContentMethod.HIDE_UI_FOR_SCREENSHOT) : null;
  const ui = isUiHidden(hidden) ? hidden : null;
  let dataUrl: string;
  try {
    dataUrl =
      route === ScreenshotRoute.DEBUGGER
        ? await captureTabOnceWithDebugger(tabId)
        : await browser.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  } finally {
    if (ui) void askPage(tabId, ContentMethod.RESTORE_UI_AFTER_SCREENSHOT);
  }
  const image = await stampScreenshotLogo(dataUrl, ui?.viewportWidth ?? tab.width ?? 0);
  return {
    tabId,
    url: tab.url || "",
    title: tab.title || "",
    // False also when a background tab was captured where it is, without switching to it
    activated: route === ScreenshotRoute.ACTIVATE,
    mimeType: "image/png",
    data: image.data,
    extensionUiHidden: ui !== null,
    logo: image.logo,
  };
}

/**
 * Runs a page operation in the tab's content script. Switches Hover Inspector on in the tab first when it
 * is off, which also opens its panel there: the tools that read the page live in the content script.
 *
 * @param bringToFront - Make the tab the visible one first, for a GIF recording. Skipped when the user allowed
 *   "Record GIFs in background tabs": frames are then taken of a background tab too.
 */
export async function callContent(params: BridgeParams, method: ContentMethod, bringToFront = false): Promise<unknown> {
  const tab = await resolveTab(params);
  if (skipTab(tab, { allowLoading: true })) {
    throw new Error("Hover Inspector cannot run in this tab (browser pages, the new tab page and the web store are off limits)");
  }
  const tabId = tab.id as number;
  if (bringToFront && !tab.active && !(await canUseDebugger())) {
    await browser.tabs.update(tabId, { active: true });
    await wait(TAB_SWITCH_PAINT_MS);
  }

  await Ext.session.ready;
  if (!Ext.session.isActive(tabId)) await Ext.session.activate(tabId);

  let lastError: unknown;
  for (let attempt = 0; attempt < CONTENT_RETRIES; attempt += 1) {
    try {
      const answer = await sendMessage(HOVER_INSPECTOR_MCP_CALL, { method, params }, tabId);
      if (!answer) throw new Error("The page did not answer");
      if (!answer.ok) throw new PageError(answer.error);
      return { tabId, ...toObject(answer.result) };
    } catch (error) {
      // The page answered with an error: retrying will not change it
      if (error instanceof PageError) throw error;
      lastError = error;
      await wait(CONTENT_RETRY_DELAY_MS);
    }
  }
  throw new Error(`The page did not respond: ${errorMessage(lastError)}`);
}

class PageError extends Error {}

const toObject = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : { result: value };

/**
 * Switching Hover Inspector off removes the annotations, so a tab where it is off has none: it is not switched on
 * just to clear nothing
 */
export async function clearAnnotations(params: BridgeParams): Promise<unknown> {
  const tab = await resolveTab(params);
  await Ext.session.ready;
  if (tab.id === undefined || !Ext.session.isActive(tab.id)) return { tabId: tab.id, removed: 0, remaining: 0 };
  return callContent({ ...params, tabId: tab.id }, ContentMethod.CLEAR_ANNOTATIONS);
}
