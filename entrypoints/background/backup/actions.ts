import { backupFileName } from "@entrypoints/core/backup/backupFile";
import { loadFolderHandle } from "@entrypoints/core/backup/folderHandle";
import { BackupAction, BackupActionStatus, isBackupActionMessage } from "@entrypoints/core/backup/messages";
import type { BackupActionResult } from "@entrypoints/core/backup/messages";

import { autoSave, readAutoSaveSettings, writeAutoSaveSettings } from "./autoSave";
import { canSaveSilently, saveBackupFile } from "./saveBackupFile";

/**
 * Small extension window for the steps that need an extension page: picking the backup folder or allowing
 * access to it again, asking for the downloads permission (only an extension page may ask) and choosing a
 * backup file (in the panel, the host page could read it).
 */
async function openBackupWindow(action: BackupAction) {
  await chrome.windows.create({
    url: `${chrome.runtime.getURL("/backup.html")}#${action}`,
    type: "popup",
    width: 440,
    height: action === BackupAction.LOAD ? 420 : 280,
  });
}

async function run(action: BackupAction): Promise<BackupActionResult> {
  if (action === BackupAction.LOAD) {
    await openBackupWindow(action);
    return { status: BackupActionStatus.DONE };
  }
  if (action === BackupAction.CHOOSE_FOLDER) {
    await openBackupWindow(action);
    return { status: BackupActionStatus.DONE };
  }
  if (action === BackupAction.USE_FOLDER) {
    const folder = await loadFolderHandle();
    if (!folder) throw new Error("No backup folder was chosen");
    // Only auto-save writes lastError, so an error means auto-save was meant to run: Reconnect turns it back on
    const settings = await readAutoSaveSettings();
    const resume = settings.enabled || settings.lastError !== undefined;
    await writeAutoSaveSettings({ folderName: folder.name, lastError: undefined, ...(resume ? { enabled: true } : {}) });
    // Save right away, so the user sees at once that the folder works again
    if (resume) void autoSave();
    return { status: BackupActionStatus.DONE };
  }
  if (action === BackupAction.DISABLE_AUTO_SAVE) {
    // Switched off, an old save error is no longer the user's business
    await writeAutoSaveSettings({ enabled: false, lastError: undefined });
    return { status: BackupActionStatus.DONE };
  }
  if (!(await canSaveSilently())) {
    await openBackupWindow(action);
    return { status: BackupActionStatus.NEEDS_PERMISSION };
  }
  if (action === BackupAction.ENABLE_AUTO_SAVE) {
    await writeAutoSaveSettings({ enabled: true, lastError: undefined });
    return { status: BackupActionStatus.DONE };
  }
  const file = await saveBackupFile(backupFileName(new Date()), false);
  if (file === null) {
    // The folder lost its access between the check and the save
    await openBackupWindow(action);
    return { status: BackupActionStatus.NEEDS_PERMISSION };
  }
  return { status: BackupActionStatus.DONE, file };
}

/** Backup buttons and the auto-save switch in the launcher send their action here */
export function registerBackupActions() {
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (!isBackupActionMessage(message) || sender.id !== chrome.runtime.id) return;
    run(message.action)
      .then(sendResponse)
      .catch((error: unknown) => {
        console.error("[backup] Action failed", message.action, error);
        const result: BackupActionResult = {
          status: BackupActionStatus.FAILED,
          error: error instanceof Error ? error.message : String(error),
        };
        sendResponse(result);
      });
    // The answer comes after the async work
    return true;
  });
}
