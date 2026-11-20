import { classifyKey } from "@entrypoints/core/backup/backupKeys";
import {
  AUTO_SAVE_DELAY_MINUTES,
  AUTO_SAVE_FILE_NAME,
  BACKUP_AUTO_SAVE_KEY,
  FOLDER_GONE,
  FOLDER_NEEDS_OK,
  parseAutoSaveSettings,
} from "@entrypoints/core/backup/autoSave";
import type { AutoSaveSettings } from "@entrypoints/core/backup/autoSave";

import { saveBackupFile, saveToDownloads, usesPickedFolder } from "./saveBackupFile";

const ALARM = "hi-backup-auto-save";

let running: Promise<void> | null = null;

export async function readAutoSaveSettings(): Promise<AutoSaveSettings> {
  const stored = await chrome.storage.local.get(BACKUP_AUTO_SAVE_KEY);
  return parseAutoSaveSettings(stored[BACKUP_AUTO_SAVE_KEY]);
}

export async function writeAutoSaveSettings(update: Partial<AutoSaveSettings>) {
  // Re-read: a save may finish after the user switched auto-save off
  const current = await readAutoSaveSettings();
  await chrome.storage.local.set({ [BACKUP_AUTO_SAVE_KEY]: { ...current, ...update } });
}

/**
 * The browser keeps the folder permission only for a while (it often asks again after the backup window closed or
 * the browser restarted). Then the backup still goes to Downloads, when the user allowed that, and the status says
 * the folder needs Reconnect: no backup is lost to a forgotten permission.
 */
async function saveNow() {
  if (!(await readAutoSaveSettings()).enabled) return;
  const saved = await saveBackupFile(AUTO_SAVE_FILE_NAME, true);
  if (saved !== null) {
    await writeAutoSaveSettings({ lastSavedAt: new Date().toISOString(), lastSavedTo: saved, lastError: undefined });
    return;
  }
  if (!usesPickedFolder()) {
    await writeAutoSaveSettings({ lastError: "Saving to Downloads is not allowed. Switch auto-save off and on." });
    return;
  }
  const fallback = await saveToDownloads(AUTO_SAVE_FILE_NAME, true);
  await writeAutoSaveSettings(
    fallback === null
      ? { lastError: FOLDER_NEEDS_OK }
      : { lastSavedAt: new Date().toISOString(), lastSavedTo: fallback, lastError: FOLDER_NEEDS_OK },
  );
}

/** What the user reads for a failed save: a moved folder or a lost permission in words, other errors as they are */
function describeSaveError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotFoundError") return FOLDER_GONE;
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return FOLDER_NEEDS_OK;
  }
  return error instanceof Error ? error.message : String(error);
}

/** One auto-save at a time; a change during a save schedules the next one */
export function autoSave() {
  if (running) return running;
  running = saveNow()
    .catch(async (error: unknown) => {
      console.error("[backup] Auto-save failed", error);
      await writeAutoSaveSettings({ lastError: describeSaveError(error) }).catch(() => undefined);
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/**
 * While auto-save is on, a change to any backed-up data schedules a save a few minutes later, which
 * overwrites one file in the backup folder. Switching it on saves at once.
 */
export function registerBackupAutoSave() {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    const setting = changes[BACKUP_AUTO_SAVE_KEY];
    if (setting) {
      const was = parseAutoSaveSettings(setting.oldValue).enabled;
      const is = parseAutoSaveSettings(setting.newValue).enabled;
      if (is && !was) void autoSave();
      if (!is && was) void chrome.alarms.clear(ALARM);
    }

    if (!Object.keys(changes).some((key) => classifyKey(key) !== null)) return;
    readAutoSaveSettings()
      .then(async (settings) => {
        // An alarm that is already waiting covers this change too
        if (settings.enabled && !(await chrome.alarms.get(ALARM))) {
          await chrome.alarms.create(ALARM, { delayInMinutes: AUTO_SAVE_DELAY_MINUTES });
        }
      })
      .catch((error: unknown) => console.error("[backup] Could not schedule the auto-save", error));
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void autoSave();
  });
}
