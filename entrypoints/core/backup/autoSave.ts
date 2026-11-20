/** Auto-save preference and status, in browser.storage.local (never part of a backup itself) */
export const BACKUP_AUTO_SAVE_KEY = "backupAutoSave";
/** Folder under the browser's downloads folder for every backup file */
export const AUTO_SAVE_FOLDER = "hover-inspector";
/** Auto-save overwrites this one file, in the backup folder */
export const AUTO_SAVE_FILE_NAME = "hover-inspector-backup.json";
/** Auto-save file as shown for the downloads folder */
export const AUTO_SAVE_FILE = `${AUTO_SAVE_FOLDER}/${AUTO_SAVE_FILE_NAME}`;
/** A save runs this long after the first change, so a burst of edits makes one file */
export const AUTO_SAVE_DELAY_MINUTES = 5;

/** Background → offscreen document: turn this JSON into a blob URL for chrome.downloads */
export const BACKUP_BLOB_URL_REQUEST = "HOVER_INSPECTOR_BACKUP_BLOB_URL";

export interface AutoSaveSettings {
  enabled: boolean;
  /** ISO time of the last successful save */
  lastSavedAt?: string;
  /** Why the last save failed; cleared by the next successful one */
  lastError?: string;
  /** Name of the folder the user picked; the handle itself is in IndexedDB (folderHandle.ts) */
  folderName?: string;
  /** Where the last successful save went, e.g. "Backups/hover-inspector-backup.json" or "Downloads/hover-inspector/…" */
  lastSavedTo?: string;
}

/** lastError when the browser no longer lets the extension write to the picked folder */
export const FOLDER_NEEDS_OK = "The browser needs your OK to use the backup folder again. Press Reconnect.";
/** lastError when the picked folder was moved or deleted */
export const FOLDER_GONE = "The backup folder was moved or deleted. Press Reconnect to choose it again.";

/** The status line under the auto-save switch */
export interface AutoSaveStatus {
  text: string;
  tone: "ok" | "warning" | "error";
}

/**
 * What the user reads about auto-save. A save that fell back to Downloads (the folder needs the user's OK) is a
 * warning, a save that did not happen is an error; both show even with auto-save off, so "Reconnect…" is never
 * a button without a reason.
 */
export function describeAutoSave(settings: AutoSaveSettings, defaultTarget: string, formatTime: (iso: string) => string): AutoSaveStatus | null {
  const saved = settings.lastSavedAt ? `Saved ${formatTime(settings.lastSavedAt)}` : "";
  const fellBack = settings.lastError && settings.lastSavedTo?.startsWith("Downloads/");
  if (fellBack) return { text: `${saved} to ${settings.lastSavedTo}. ${settings.lastError}`, tone: "warning" };
  if (settings.lastError) return { text: `Not saved: ${settings.lastError}`, tone: "error" };
  if (!settings.enabled) return null;
  return { text: `${saved ? `${saved} · ` : ""}${settings.lastSavedTo ?? defaultTarget}`, tone: "ok" };
}

export interface BlobUrlRequest {
  type: typeof BACKUP_BLOB_URL_REQUEST;
  json: string;
}

export interface BlobUrlResponse {
  url: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads the stored settings; anything malformed counts as "off" */
export function parseAutoSaveSettings(value: unknown): AutoSaveSettings {
  if (!isRecord(value)) return { enabled: false };
  return {
    enabled: value.enabled === true,
    lastSavedAt: typeof value.lastSavedAt === "string" ? value.lastSavedAt : undefined,
    lastError: typeof value.lastError === "string" ? value.lastError : undefined,
    folderName: typeof value.folderName === "string" ? value.folderName : undefined,
    lastSavedTo: typeof value.lastSavedTo === "string" ? value.lastSavedTo : undefined,
  };
}

export function isBlobUrlRequest(message: unknown): message is BlobUrlRequest {
  return isRecord(message) && message.type === BACKUP_BLOB_URL_REQUEST && typeof message.json === "string";
}

export function isBlobUrlResponse(message: unknown): message is BlobUrlResponse {
  return isRecord(message) && typeof message.url === "string" && message.url.startsWith("blob:");
}
