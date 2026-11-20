import { browser } from "wxt/browser";

import { MCP_BRIDGE_SETTINGS_KEY, normalizeBridgeSettings } from "@entrypoints/core/mcp/protocol";
import {
  PAGE_CAPTURE_IDLE_MS,
  PAGE_CAPTURE_KEY,
  PAGE_CAPTURE_SCRIPT_FILE,
  PAGE_CAPTURE_SCRIPT_ID,
} from "@entrypoints/core/pageCapture/constants";
import { originPatterns, releasedOrigins } from "@entrypoints/core/pageCapture/origins";
import { CaptureCommand } from "@entrypoints/core/pageCapture/types";

/**
 * Page capture (core/pageCapture/install.ts) exists only in tabs an AI agent works in, and only for as long as
 * it keeps asking: nothing is injected anywhere else, and when the agent is gone (PAGE_CAPTURE_IDLE_MS without a
 * request, the MCP bridge turned off, the tab closed) the page's console, fetch and XHR are put back as they were.
 *
 * To record a page from its first script, the capture script is also registered for the origin of every such tab
 * (document_start, the page's own world), and unregistered when the last such tab is released. Other tabs on
 * the same origin get it too while that lasts, so when an origin is released every tab on it is put back, not
 * only the agent's. Chromium only: Firefox cannot register scripts for the page's world.
 */

// origin -> tabs capturing there
const sessions = new Map<number, string>();
const idleTimers = new Map<number, ReturnType<typeof setTimeout>>();
const SESSIONS_KEY = "pageCaptureSessions";

// Everything that changes sessions or the registration goes through one queue: quick calls must not interleave
let queue: Promise<unknown> = Promise.resolve();
const run = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
};

/** The origin of a page capture can work on (http and https only), or null */
export function captureOrigin(url: string | undefined): string | null {
  try {
    const parsed = new URL(url ?? "");
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

const persist = () =>
  chrome.storage.session.set({ [SESSIONS_KEY]: Object.fromEntries(sessions) }).catch(() => undefined);

async function syncRegistration() {
  const matches = [...new Set(sessions.values())].map((origin) => `${origin}/*`);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [PAGE_CAPTURE_SCRIPT_ID] });
  if (matches.length === 0) {
    if (existing.length > 0) await chrome.scripting.unregisterContentScripts({ ids: [PAGE_CAPTURE_SCRIPT_ID] });
  } else if (existing.length > 0) {
    await chrome.scripting.updateContentScripts([{ id: PAGE_CAPTURE_SCRIPT_ID, matches }]);
  } else {
    await chrome.scripting.registerContentScripts([
      {
        id: PAGE_CAPTURE_SCRIPT_ID,
        js: [PAGE_CAPTURE_SCRIPT_FILE],
        matches,
        runAt: "document_start",
        world: "MAIN",
        allFrames: false,
      },
    ]);
  }
}

/** Runs in the page: takes the page's APIs back. Must stand alone: no imports, no outer variables. */
function stopInPage(keyName: string, command: string): void {
  const control = (window as unknown as Record<symbol, unknown>)[Symbol.for(keyName)];
  if (typeof control === "function") control(command);
}

const stopInTab = (tabId: number) =>
  chrome.scripting
    .executeScript({ target: { tabId, frameIds: [0] }, world: "MAIN", func: stopInPage, args: [PAGE_CAPTURE_KEY, CaptureCommand.STOP] })
    .catch(() => undefined);

/** Puts back every open tab of origins nobody captures any more (the agent's own and the others) */
async function stopOrigins(origins: string[]) {
  if (origins.length === 0) return;
  const tabs = await chrome.tabs.query({ url: originPatterns(origins) }).catch(() => [] as chrome.tabs.Tab[]);
  await Promise.all(tabs.map((tab) => (tab.id === undefined ? undefined : stopInTab(tab.id))));
}

/** Changes the sessions and the registration, then stops the tabs of the origins that were let go */
async function updateSessions(change: () => void) {
  const before = [...sessions.values()];
  change();
  await persist();
  await syncRegistration();
  await stopOrigins(releasedOrigins(before, sessions.values()));
}

function armIdleTimer(tabId: number) {
  const previous = idleTimers.get(tabId);
  if (previous) clearTimeout(previous);
  idleTimers.set(tabId, setTimeout(() => void releasePageCapture(tabId), PAGE_CAPTURE_IDLE_MS));
}

/** The agent works in this tab: capture may run there, and keeps running while requests keep coming */
export function holdPageCapture(tabId: number, url: string | undefined): Promise<void> {
  return run(async () => {
    const origin = captureOrigin(url);
    if (!origin) throw new Error("Page capture works on http and https pages only");
    armIdleTimer(tabId);
    if (sessions.get(tabId) === origin) return;
    // A tab that moved to another site may have been the last one on its old origin
    await updateSessions(() => sessions.set(tabId, origin));
  });
}

/** Injects the recorder into the tab now (a page already open has no recorder until this) */
export async function injectPageCapture(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: "MAIN", files: [PAGE_CAPTURE_SCRIPT_FILE] });
}

/** Done with this tab: unregister its origin if no other tab needs it, and put the page back as it was */
export function releasePageCapture(tabId: number, pageIsGone = false): Promise<void> {
  return run(async () => {
    const timer = idleTimers.get(tabId);
    if (timer) clearTimeout(timer);
    idleTimers.delete(tabId);
    if (!sessions.has(tabId)) return;
    await updateSessions(() => sessions.delete(tabId));
    // Its origin is still held by another tab: put back at least this one
    if (!pageIsGone) await stopInTab(tabId);
  });
}

function releaseAll(): Promise<void> {
  return run(async () => {
    idleTimers.forEach((timer) => clearTimeout(timer));
    idleTimers.clear();
    await updateSessions(() => sessions.clear());
  });
}

export function registerPageCapture() {
  // After a restart: an earlier run (or an older version, which registered the script for every page) may have
  // left the script registered or a recorder in a tab. Take it all back.
  void run(async () => {
    const stored = await chrome.storage.session.get(SESSIONS_KEY).catch(() => ({}) as Record<string, unknown>);
    const left = stored[SESSIONS_KEY];
    const entries = typeof left === "object" && left !== null ? Object.entries(left as Record<string, unknown>) : [];
    const tabIds = entries.map(([id]) => Number(id)).filter(Number.isInteger);
    const origins = entries.map(([, origin]) => origin).filter((origin): origin is string => typeof origin === "string");
    await persist();
    await syncRegistration();
    await Promise.all(tabIds.map(stopInTab));
    // Tabs of those origins the agent never used got the registered recorder too
    await stopOrigins([...new Set(origins)]);
  }).catch((error) => console.warn("Page capture: cleanup failed", error));

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[MCP_BRIDGE_SETTINGS_KEY]) return;
    if (!normalizeBridgeSettings(changes[MCP_BRIDGE_SETTINGS_KEY].newValue).enabled) void releaseAll();
  });
  chrome.tabs.onRemoved.addListener((tabId) => void releasePageCapture(tabId, true));
  chrome.tabs.onReplaced.addListener((_added, removed) => void releasePageCapture(removed, true));
  // The tab went to another site: capture follows only if it is a page it can work on
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    const origin = sessions.get(tabId);
    if (!origin || !info.url) return;
    const next = captureOrigin(info.url);
    if (next === origin) return;
    if (next === null) void releasePageCapture(tabId, true);
    else void holdPageCapture(tabId, info.url).then(() => injectPageCapture(tabId)).catch(() => undefined);
  });
  chrome.runtime.onSuspend.addListener(() => void releaseAll());
}
