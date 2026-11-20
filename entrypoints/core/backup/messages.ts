/** Launcher or backup window → background: do a backup action */
export const BACKUP_ACTION = "HOVER_INSPECTOR_BACKUP_ACTION";

export enum BackupAction {
  /** Save all data to a dated file in the chosen folder (or Downloads/hover-inspector/ without folder support) */
  SAVE_NOW = "saveNow",
  ENABLE_AUTO_SAVE = "enableAutoSave",
  DISABLE_AUTO_SAVE = "disableAutoSave",
  /** Open the window that loads a backup file */
  LOAD = "load",
  /** Open the window that picks the backup folder, or gives the extension access to it again */
  CHOOSE_FOLDER = "chooseFolder",
  /** The window picked a folder: remember its name and start saving to it */
  USE_FOLDER = "useFolder",
}

export enum BackupActionStatus {
  DONE = "done",
  /** No folder access or downloads permission yet; the window that asks for it was opened */
  NEEDS_PERMISSION = "needsPermission",
  FAILED = "failed",
}

export interface BackupActionMessage {
  type: typeof BACKUP_ACTION;
  action: BackupAction;
}

export interface BackupActionResult {
  status: BackupActionStatus;
  /** Where the file was saved, for the user, e.g. "Backups/hover-inspector-backup-2026-11-21.json" */
  file?: string;
  error?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function isBackupAction(value: unknown): value is BackupAction {
  return Object.values(BackupAction).some((action) => action === value);
}

export function isBackupActionMessage(message: unknown): message is BackupActionMessage {
  return isRecord(message) && message.type === BACKUP_ACTION && isBackupAction(message.action);
}

export function isBackupActionResult(value: unknown): value is BackupActionResult {
  return isRecord(value) && Object.values(BackupActionStatus).some((status) => status === value.status);
}
