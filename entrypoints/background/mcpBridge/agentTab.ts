import { browser } from "wxt/browser";

import {
  MCP_AGENT_ACTIVE_MS,
  MCP_BRIDGE_SETTINGS_KEY,
  normalizeBridgeSettings,
  TAB_BRIDGE_METHODS,
} from "@entrypoints/core/mcp/protocol";
import type { BridgeParams, BridgeRequest } from "@entrypoints/core/mcp/types";

import { skipTab } from "../shared/utils";
import { AGENT_FAVICON_URL, setPageFavicon } from "./agentFavicon";
import { optionalTabId } from "./params";

/**
 * Shows the user which tab an AI agent works in: while requests for a tab keep coming, the tab sits in a
 * violet "AI agent" tab group and shows an "AI" favicon. Both are undone MCP_AGENT_ACTIVE_MS after the last
 * request, when the bridge is turned off, and when the tab goes away. A tab the user already put into a group
 * of their own stays there (only its favicon changes), and a group is removed only if we made it.
 * Tab groups are Chromium only; elsewhere the favicon alone is changed.
 */

const AGENT_TAB_STATE_KEY = "mcpAgentTab";
const GROUP_TITLE = "AI agent";

interface AgentTabState {
  tabId: number;
  /** We made the tab group, so we take the tab out of it again */
  createdGroup: boolean;
}

let state: AgentTabState | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
// Requests come in parallel; marking and releasing must not interleave
let queue: Promise<void> = Promise.resolve();

const enqueue = (work: () => Promise<void>) => {
  queue = queue.then(work).catch((error) => console.warn("Agent tab marker failed", error));
};

const isState = (raw: unknown): raw is AgentTabState =>
  typeof raw === "object" &&
  raw !== null &&
  Number.isInteger((raw as AgentTabState).tabId) &&
  typeof (raw as AgentTabState).createdGroup === "boolean";

/** Kept in session storage: a restarted service worker must still be able to undo what it did */
const persist = () =>
  (state
    ? chrome.storage.session.set({ [AGENT_TAB_STATE_KEY]: state })
    : chrome.storage.session.remove(AGENT_TAB_STATE_KEY)
  ).catch(() => undefined);

async function applyFavicon(tabId: number, url: string | null) {
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: setPageFavicon, args: [url] });
  } catch {
    // The tab closed, is a browser page or is being navigated: nothing to change there
  }
}

async function groupTab(tab: chrome.tabs.Tab, tabId: number): Promise<boolean> {
  if (!chrome.tabGroups || tab.pinned || tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE) return false;
  try {
    const groupId = await chrome.tabs.group({ tabIds: [tabId] });
    await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: "purple", collapsed: false });
    return true;
  } catch {
    return false;
  }
}

function armIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => enqueue(release), MCP_AGENT_ACTIVE_MS);
}

async function mark(tabId: number) {
  armIdleTimer();
  if (state?.tabId === tabId) return;
  if (state) await release();
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  if (!tab || skipTab(tab, { allowLoading: true })) return;
  armIdleTimer();
  const createdGroup = await groupTab(tab, tabId);
  state = { tabId, createdGroup };
  await persist();
  await applyFavicon(tabId, AGENT_FAVICON_URL);
}

async function release() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  const current = state;
  state = null;
  await persist();
  if (!current) return;
  await applyFavicon(current.tabId, null);
  if (current.createdGroup) await chrome.tabs.ungroup([current.tabId]).catch(() => undefined);
}

/** The tab a request works on: the one it names, else the active tab of the focused window */
async function targetTab(params: BridgeParams): Promise<number | undefined> {
  try {
    const tabId = optionalTabId(params);
    if (tabId !== undefined) return tabId;
    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    return tab?.id;
  } catch {
    return undefined;
  }
}

/** Called for every agent request; only the ones that work on a tab mark it */
export function markAgentTab(request: BridgeRequest) {
  if (!TAB_BRIDGE_METHODS.has(request.method)) return;
  enqueue(async () => {
    const tabId = await targetTab(request.params);
    if (tabId !== undefined) await mark(tabId);
  });
}

/** The tab is gone: there is nothing left to undo in it */
const forget = (tabId: number) => {
  if (state?.tabId !== tabId) return;
  state = null;
  void persist();
};

export function registerAgentTab() {
  // After a service worker restart: undo what the previous run left behind
  enqueue(async () => {
    const stored = await chrome.storage.session.get(AGENT_TAB_STATE_KEY).catch(() => ({}));
    const left = (stored as Record<string, unknown>)[AGENT_TAB_STATE_KEY];
    if (isState(left) && !state) {
      state = left;
      await release();
    }
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[MCP_BRIDGE_SETTINGS_KEY]) return;
    if (!normalizeBridgeSettings(changes[MCP_BRIDGE_SETTINGS_KEY].newValue).enabled) enqueue(release);
  });

  chrome.tabs.onRemoved.addListener(forget);
  chrome.tabs.onReplaced.addListener((_added, removed) => forget(removed));
  // A new page in the tab starts with its own favicon
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status === "complete" && state?.tabId === tabId) enqueue(() => applyFavicon(tabId, AGENT_FAVICON_URL));
  });
  chrome.runtime.onSuspend.addListener(() => enqueue(release));
}
