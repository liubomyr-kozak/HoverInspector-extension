import { APP_STORE_STATE } from "@entrypoints/core/constants";
import { AUTOMATION_SCENARIO_PREFIX, LIVE_WATCH_SETTINGS_KEY } from "@entrypoints/core/constants/automation";
import { CSS_SNAPSHOT_PREFIX, CSS_SNAPSHOTS_LIST_KEY } from "@entrypoints/core/constants/cssSnapshot";
import { GRID_STORAGE_KEY, THEME_STORAGE_KEY } from "@entrypoints/core/constants/designTheme";
import {
  ELEMENT_DETAILS_LIST_KEY,
  ELEMENT_DETAILS_PANEL_POSITION_KEY,
  ELEMENT_DETAILS_PREFIX,
} from "@entrypoints/core/constants/elementDetails";
import { HIDE_GIF_LOGO_KEY } from "@entrypoints/core/constants/gifRecording";
import { NOTEFORM_PANEL_POSITION_KEY, NOTES_STORAGE_KEY } from "@entrypoints/core/constants/notes";

import { BackupGroup } from "./types";

/*
 * Keys owned by tool modules. They are repeated here, not imported, so the background bundle does not pull
 * in tool UI code; backupKeys.test.ts checks they still match the owners' constants.
 */
export const HOVER_CARD_KEY = "hoverCardConfig";
export const CSS_OUTPUT_PREFS_KEY = "inspectorCssOutputPrefs";
export const UNIT_CONVERTER_HISTORY_KEY = "unitConverterHistory";
export const LIVE_WATCH_LOG_PREFIX = "automationLiveWatchLog:";
export const LIVE_WATCH_HIDDEN_KEY = "automationLiveWatchHidden";
export const LIVE_WATCH_LEGACY_EVENTS_KEY = "automationLiveWatchEvents";
export const LIVE_WATCH_REMEMBERED_KEY = "automationLiveWatchRemembered";
/** Name of the notes chrome slice: notes, groups and the saved colour palettes */
export const NOTES_SLICE_KEY = "notes";

const EXECUTION_HISTORY_PREFIX = `${AUTOMATION_SCENARIO_PREFIX}ex_hist_`;

/** Saved while a scenario is being edited; restoring it would reopen a stale editor */
const SCENARIO_EDITING_STATE_KEY = `${AUTOMATION_SCENARIO_PREFIX}automation_scenario_editing_state`;

const EXACT_KEYS: Record<string, BackupGroup> = {
  [APP_STORE_STATE]: BackupGroup.SETTINGS,
  [LIVE_WATCH_SETTINGS_KEY]: BackupGroup.SETTINGS,
  [THEME_STORAGE_KEY]: BackupGroup.SETTINGS,
  [GRID_STORAGE_KEY]: BackupGroup.SETTINGS,
  [HOVER_CARD_KEY]: BackupGroup.SETTINGS,
  [CSS_OUTPUT_PREFS_KEY]: BackupGroup.SETTINGS,
  [UNIT_CONVERTER_HISTORY_KEY]: BackupGroup.SETTINGS,
  [NOTES_SLICE_KEY]: BackupGroup.SETTINGS,
  [NOTES_STORAGE_KEY]: BackupGroup.SETTINGS,
  [HIDE_GIF_LOGO_KEY]: BackupGroup.SETTINGS,
  [NOTEFORM_PANEL_POSITION_KEY]: BackupGroup.SETTINGS,
  [ELEMENT_DETAILS_PANEL_POSITION_KEY]: BackupGroup.SETTINGS,
  [LIVE_WATCH_HIDDEN_KEY]: BackupGroup.LIVE_WATCH_LOG,
  [LIVE_WATCH_LEGACY_EVENTS_KEY]: BackupGroup.LIVE_WATCH_LOG,
  // Typed values, which only reach storage.local while the backup is on (see rememberedValues.ts)
  [LIVE_WATCH_REMEMBERED_KEY]: BackupGroup.LIVE_WATCH_LOG,
  [CSS_SNAPSHOTS_LIST_KEY]: BackupGroup.SNAPSHOTS,
  [ELEMENT_DETAILS_LIST_KEY]: BackupGroup.SNAPSHOTS,
};

// Checked in order: the history prefix is inside the scenario prefix, so it comes first
const PREFIXES: ReadonlyArray<readonly [string, BackupGroup]> = [
  [EXECUTION_HISTORY_PREFIX, BackupGroup.EXECUTION_HISTORY],
  [AUTOMATION_SCENARIO_PREFIX, BackupGroup.SETTINGS],
  [LIVE_WATCH_LOG_PREFIX, BackupGroup.LIVE_WATCH_LOG],
  [CSS_SNAPSHOT_PREFIX, BackupGroup.SNAPSHOTS],
  [ELEMENT_DETAILS_PREFIX, BackupGroup.SNAPSHOTS],
];

/**
 * Says which backup group a browser.storage.local key belongs to. This is an allowlist: every other key
 * (the MCP bridge switch, running playback sessions, replay hand-offs, unknown keys) is never exported and
 * never imported, so a crafted file cannot turn on the bridge or plant arbitrary keys.
 */
export function classifyKey(key: string): BackupGroup | null {
  if (key === SCENARIO_EDITING_STATE_KEY) return null;
  const exact = EXACT_KEYS[key];
  if (exact) return exact;
  for (const [prefix, group] of PREFIXES) {
    // A bare prefix is not a record
    if (key.startsWith(prefix) && key.length > prefix.length) return group;
  }
  return null;
}

export const BACKUP_GROUPS: readonly BackupGroup[] = Object.values(BackupGroup);
