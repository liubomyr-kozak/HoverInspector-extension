/** A part of the user's data that a backup holds */
export enum BackupGroup {
  /** Tool settings, scenarios, schedules, triggers, functions, palettes, the launcher layout */
  SETTINGS = "settings",
  /** The Live Watching event log */
  LIVE_WATCH_LOG = "liveWatchLog",
  /** CSS snapshots and saved element details */
  SNAPSHOTS = "snapshots",
  /** Automation scenario run history */
  EXECUTION_HISTORY = "executionHistory",
}

/** The JSON file a backup writes */
export interface BackupFile {
  format: string;
  version: number;
  /** ISO time of the save */
  createdAt: string;
  /** Extension version that made the file */
  extensionVersion: string;
  groups: BackupGroup[];
  /** browser.storage.local items exactly as stored, so they restore byte for byte */
  data: Record<string, unknown>;
}

export type BackupParseResult =
  | { ok: true; backup: BackupFile; skippedKeys: string[] }
  | { ok: false; error: string };
