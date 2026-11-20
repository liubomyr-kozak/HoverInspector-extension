import { buildBackup } from "@entrypoints/core/backup/backupFile";
import { BACKUP_GROUPS } from "@entrypoints/core/backup/backupKeys";
import { AUTO_SAVE_FOLDER, BACKUP_BLOB_URL_REQUEST, isBlobUrlResponse } from "@entrypoints/core/backup/autoSave";
import type { BlobUrlRequest } from "@entrypoints/core/backup/autoSave";
import { folderPermission, loadFolderHandle } from "@entrypoints/core/backup/folderHandle";
import { writeTextToFolder } from "@entrypoints/core/backup/writeToFolder";

const OFFSCREEN_PATH = "/backup-offscreen.html";
/** The blob must live until the browser has read it */
const DOWNLOAD_TIMEOUT_MS = 120_000;

/** Chromium can write to a picked folder from the background; other browsers save to the downloads folder */
export function usesPickedFolder(): boolean {
  return typeof chrome.offscreen !== "undefined";
}

export function hasDownloadsPermission(): Promise<boolean> {
  return chrome.permissions.contains({ permissions: ["downloads"] });
}

/** A blob URL for the file. Firefox's background page can make one; Chrome's service worker needs an offscreen document. */
async function createFileUrl(json: string): Promise<{ url: string; release: () => void }> {
  if (typeof URL.createObjectURL === "function") {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    return { url, release: () => URL.revokeObjectURL(url) };
  }
  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.BLOBS],
      justification: "Builds the Hover Inspector backup file for downloading",
    });
  }
  const request: BlobUrlRequest = { type: BACKUP_BLOB_URL_REQUEST, json };
  const response: unknown = await chrome.runtime.sendMessage(request);
  if (!isBlobUrlResponse(response)) throw new Error("The offscreen document returned no file");
  // Closing the document revokes its blob URLs
  return { url: response.url, release: () => void chrome.offscreen.closeDocument().catch(() => undefined) };
}

function waitForDownload(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (error?: Error) => {
      clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(listener);
      if (error) reject(error);
      else resolve();
    };
    const listener = (delta: chrome.downloads.DownloadDelta) => {
      if (delta.id !== id) return;
      if (delta.state?.current === "complete") done();
      else if (delta.state?.current === "interrupted") done(new Error(delta.error?.current || "The download was interrupted"));
    };
    const timer = setTimeout(() => done(new Error("The download did not finish")), DOWNLOAD_TIMEOUT_MS);
    chrome.downloads.onChanged.addListener(listener);
  });
}

let queue: Promise<unknown> = Promise.resolve();

async function backupJson(): Promise<string> {
  const items = await chrome.storage.local.get(null);
  const backup = buildBackup(items, BACKUP_GROUPS, {
    createdAt: new Date().toISOString(),
    extensionVersion: chrome.runtime.getManifest().version,
  });
  return JSON.stringify(backup);
}

async function downloadBackup(filename: string, overwrite: boolean): Promise<void> {
  const file = await createFileUrl(await backupJson());
  try {
    const id = await chrome.downloads.download({
      url: file.url,
      filename,
      conflictAction: overwrite ? "overwrite" : "uniquify",
      saveAs: false,
    });
    await waitForDownload(id);
  } finally {
    file.release();
  }
}

/** Whether a backup can be written now without asking the user */
export async function canSaveSilently(): Promise<boolean> {
  if (!usesPickedFolder()) return hasDownloadsPermission();
  const folder = await loadFolderHandle();
  return folder !== null && (await folderPermission(folder)) === "granted";
}

/**
 * Writes all backed-up data under the downloads folder, whatever the browser: the fallback of a Chromium auto-save
 * whose folder needs the user's OK again. Null without the downloads permission.
 */
export function saveToDownloads(fileName: string, overwrite: boolean): Promise<string | null> {
  const run = queue.then(async (): Promise<string | null> => {
    if (!(await hasDownloadsPermission())) return null;
    const path = `${AUTO_SAVE_FOLDER}/${fileName}`;
    await downloadBackup(path, overwrite);
    return `Downloads/${path}`;
  });
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Writes all backed-up data to a file: into the folder the user picked (Chromium), else under the downloads
 * folder. Saves run one after another: Chrome allows only one offscreen document at a time.
 *
 * @param fileName - File name without a folder, e.g. "backup.json"
 * @param overwrite - Replace an existing file instead of adding " (1)" to the name
 * @returns Where the file went, for the user; null when the user has to pick the folder or allow downloads first
 */
export function saveBackupFile(fileName: string, overwrite: boolean): Promise<string | null> {
  const run = queue.then(async (): Promise<string | null> => {
    if (!usesPickedFolder()) {
      if (!(await hasDownloadsPermission())) return null;
      const path = `${AUTO_SAVE_FOLDER}/${fileName}`;
      await downloadBackup(path, overwrite);
      return `Downloads/${path}`;
    }
    const folder = await loadFolderHandle();
    if (!folder || (await folderPermission(folder)) !== "granted") return null;
    const written = await writeTextToFolder(folder, fileName, await backupJson(), overwrite);
    return `${folder.name}/${written}`;
  });
  queue = run.catch(() => undefined);
  return run;
}
