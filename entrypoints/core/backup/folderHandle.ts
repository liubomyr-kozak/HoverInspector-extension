/**
 * The backup folder the user picked. A FileSystemDirectoryHandle cannot be stored as JSON, so it lives in
 * IndexedDB of the extension origin, which the background and the extension pages share. The page's own
 * storage is never used.
 */

const DB_NAME = "hover-inspector-backup";
const STORE = "folder";
const KEY = "backupFolder";

export type FolderPermission = "granted" | "prompt" | "denied";

interface PermissionDescriptor {
  mode: "readwrite";
}

/** The permission methods of a directory handle; the DOM typings of this TypeScript version lack them */
export interface BackupFolderHandle extends FileSystemDirectoryHandle {
  queryPermission(descriptor: PermissionDescriptor): Promise<FolderPermission>;
  requestPermission(descriptor: PermissionDescriptor): Promise<FolderPermission>;
}

const READ_WRITE: PermissionDescriptor = { mode: "readwrite" };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the backup folder store"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("The backup folder store failed"));
    });
  } finally {
    db.close();
  }
}

export function isBackupFolderHandle(value: unknown): value is BackupFolderHandle {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === "directory" &&
    "queryPermission" in value &&
    typeof value.queryPermission === "function"
  );
}

export async function saveFolderHandle(handle: BackupFolderHandle): Promise<void> {
  await withStore("readwrite", (store) => store.put(handle, KEY));
}

/** The stored folder, or null when none was picked */
export async function loadFolderHandle(): Promise<BackupFolderHandle | null> {
  const value: unknown = await withStore("readonly", (store) => store.get(KEY));
  return isBackupFolderHandle(value) ? value : null;
}

/** Whether the extension may write to the folder now. After a browser restart this is often "prompt". */
export async function folderPermission(handle: BackupFolderHandle): Promise<FolderPermission> {
  return handle.queryPermission(READ_WRITE);
}

/** Needs a user click; call it only from an extension page */
export async function requestFolderPermission(handle: BackupFolderHandle): Promise<FolderPermission> {
  return handle.requestPermission(READ_WRITE);
}

/**
 * Whether backups go to a picked folder, judged in any context (a content script on an http page has no
 * showDirectoryPicker, but the background still writes to the folder): Chromium browsers do, others use Downloads
 */
export function backupUsesFolder(): boolean {
  return typeof navigator !== "undefined" && /(Chrome|Chromium)\//.test(navigator.userAgent);
}

/** Whether this page can pick a folder (Chromium); Firefox and Safari fall back to the downloads folder. Pages only: workers have no picker. */
export function canPickFolder(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: { id?: string; mode?: "read" | "readwrite" }) => Promise<BackupFolderHandle>;
  }
}
