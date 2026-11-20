import { useSyncExternalStore } from "react";
import { browser } from "wxt/browser";
import { LIVE_WATCH_SETTINGS_KEY } from "@entrypoints/core/constants/automation";
import { LiveWatchSettings, WatchLogMode, WatchPanelLayout } from "./types";

/**
 * Live watching preferences, kept in browser.storage.local (the extension's storage in this browser
 * profile). Nothing here is ever sent anywhere. The settings follow the user to other tabs at once.
 * The watched actions themselves are in watchLogStorage.ts.
 */
export { LIVE_WATCH_SETTINGS_KEY };

/** Remembered "don't suggest again" choices; the oldest are forgotten first */
const DISMISSED_LIMIT = 200;

/** How many actions the log can keep: the choices offered in the panel */
export const WATCH_LIMIT_OPTIONS = [100, 250, 500, 1000, 2000, 5000];
export const DEFAULT_WATCH_LIMIT = 1000;

export const DEFAULT_PANEL: WatchPanelLayout = { open: true, x: 16, y: 96, width: 360, height: 460, dockHeight: 0, dockFull: false, minimized: false };

const DEFAULT_SETTINGS: LiveWatchSettings = {
  enabled: false,
  dismissedPatterns: [],
  removedSteps: {},
  mutedFields: [],
  mode: WatchLogMode.SMART,
  limit: DEFAULT_WATCH_LIMIT,
  allSites: false,
  showPathDots: true,
  panel: DEFAULT_PANEL,
};

const storage = () => browser?.storage?.local;

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(-DISMISSED_LIMIT) : [];

const finite = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

function normalizePanel(raw: unknown): WatchPanelLayout {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PANEL };
  const value = raw as Partial<WatchPanelLayout>;
  return {
    open: typeof value.open === "boolean" ? value.open : DEFAULT_PANEL.open,
    x: Math.max(0, finite(value.x, DEFAULT_PANEL.x)),
    y: Math.max(0, finite(value.y, DEFAULT_PANEL.y)),
    width: Math.max(280, finite(value.width, DEFAULT_PANEL.width)),
    height: Math.max(240, finite(value.height, DEFAULT_PANEL.height)),
    dockHeight: Math.max(0, finite(value.dockHeight, DEFAULT_PANEL.dockHeight)),
    dockFull: value.dockFull === true,
    minimized: value.minimized === true,
  };
}

/** Only whole, non-negative step indices of at most DISMISSED_LIMIT groups survive; the oldest groups are forgotten first */
function normalizeRemovedSteps(raw: unknown): Record<string, number[]> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>).flatMap(([groupId, indices]): [string, number[]][] => {
    if (!Array.isArray(indices)) return [];
    const valid = [...new Set(indices.filter((index): index is number => Number.isInteger(index) && index >= 0))].sort((a, b) => a - b);
    return valid.length ? [[groupId, valid]] : [];
  });
  return Object.fromEntries(entries.slice(-DISMISSED_LIMIT));
}

export function normalizeSettings(raw: unknown): LiveWatchSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS, panel: { ...DEFAULT_PANEL } };
  const value = raw as Partial<LiveWatchSettings>;
  return {
    enabled: value.enabled === true,
    dismissedPatterns: stringList(value.dismissedPatterns),
    removedSteps: normalizeRemovedSteps(value.removedSteps),
    mutedFields: stringList(value.mutedFields),
    mode: value.mode === WatchLogMode.RAW ? WatchLogMode.RAW : WatchLogMode.SMART,
    limit: WATCH_LIMIT_OPTIONS.includes(value.limit as number) ? (value.limit as number) : DEFAULT_WATCH_LIMIT,
    allSites: value.allSites === true,
    // On unless the user turned it off
    showPathDots: value.showPathDots !== false,
    panel: normalizePanel(value.panel),
  };
}

// ---- settings ----

let settings: LiveWatchSettings = normalizeSettings(undefined);
let settingsLoaded = false;
const settingsListeners = new Set<() => void>();

const applySettings = (raw: unknown) => {
  settings = normalizeSettings(raw);
  settingsListeners.forEach((listener) => listener());
};

function ensureSettingsLoaded() {
  if (settingsLoaded) return;
  settingsLoaded = true;
  storage()
    ?.get(LIVE_WATCH_SETTINGS_KEY)
    .then((stored) => applySettings(stored?.[LIVE_WATCH_SETTINGS_KEY]))
    .catch(() => undefined);
  try {
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[LIVE_WATCH_SETTINGS_KEY]) return;
      const next = normalizeSettings(changes[LIVE_WATCH_SETTINGS_KEY].newValue);
      // Our own writes come back here too; skip them when nothing changed
      if (JSON.stringify(next) !== JSON.stringify(settings)) applySettings(next);
    });
  } catch {
    // No storage events (tests, standalone preview)
  }
}

export function getLiveWatchSettings(): LiveWatchSettings {
  ensureSettingsLoaded();
  return settings;
}

export function updateLiveWatchSettings(change: Partial<LiveWatchSettings>) {
  applySettings({ ...settings, ...change });
  storage()
    ?.set({ [LIVE_WATCH_SETTINGS_KEY]: settings })
    .catch(() => undefined);
}

export function setLiveWatchEnabled(enabled: boolean) {
  // Turning watching on shows the log, so the user sees at once that it works
  // Turning it off or on again starts from the window, not from a pill left behind
  updateLiveWatchSettings({ enabled, panel: { ...settings.panel, open: enabled ? true : settings.panel.open, minimized: false } });
}

/** Folds the window into the minimized pill (true) or brings the window back (false) */
export function setLiveWatchMinimized(minimized: boolean) {
  updateWatchPanel({ minimized });
}

/**
 * The launcher button of the tool: turns watching on, shows a hidden log, or turns watching off
 */
export function toggleLiveWatch() {
  if (!settings.enabled || !settings.panel.open) setLiveWatchEnabled(true);
  else setLiveWatchEnabled(false);
}

/** Live Watching is on and folded into the minimized pill */
export function useLiveWatchMinimized(): boolean {
  const { enabled, panel } = useLiveWatchSettings();
  return enabled && panel.minimized;
}

export function updateWatchPanel(change: Partial<WatchPanelLayout>) {
  updateLiveWatchSettings({ panel: { ...settings.panel, ...change } });
}

export function dismissPattern(patternId: string) {
  updateLiveWatchSettings({ dismissedPatterns: [...settings.dismissedPatterns.filter((id) => id !== patternId), patternId] });
}

/** Brings back every group hidden with "Hide this group" and every step taken out of a group */
export function restoreDismissedPatterns() {
  updateLiveWatchSettings({ dismissedPatterns: [], removedSteps: {} });
}

/** Takes one step (by its index in the group's full chain) out of a group's list; the log and other groups are untouched */
export function removeGroupStep(groupId: string, sourceIndex: number) {
  const { [groupId]: current = [], ...others } = settings.removedSteps;
  const next = [...new Set([...current, sourceIndex])].sort((a, b) => a - b);
  updateLiveWatchSettings({ removedSteps: normalizeRemovedSteps({ ...others, [groupId]: next }) });
}

export function muteField(xpath: string) {
  updateLiveWatchSettings({ mutedFields: [...settings.mutedFields.filter((id) => id !== xpath), xpath] });
}

const subscribeSettings = (listener: () => void) => {
  ensureSettingsLoaded();
  settingsListeners.add(listener);
  return () => settingsListeners.delete(listener);
};

export function useLiveWatchSettings(): LiveWatchSettings {
  return useSyncExternalStore(subscribeSettings, getLiveWatchSettings);
}
