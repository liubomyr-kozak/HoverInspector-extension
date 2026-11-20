import { GifFrameKind, type GifCueStyle, type GifRecordingMode, type GifStoredFrame } from "@entrypoints/shared/gifRecording/types";

/**
 * IndexedDB store of the frames of GIF recordings. The MV3 service worker can be stopped in the middle of a
 * run, so neither frames nor session data are kept in memory. Frames are bytes the page must never see, which
 * is also why they are not in extension storage.
 */

const DB_NAME = "hover-inspector-gif-recording";
const SESSIONS = "sessions";
const FRAMES = "frames";
/** Recordings older than this were abandoned (browser closed, crash) */
export const STALE_SESSION_MS = 60 * 60 * 1000;

export interface StoredSession {
  id: string;
  mode: GifRecordingMode;
  /** The tab that started it; for a scenario run, the tab of its latest frame */
  tabId: number;
  createdAt: number;
  /** The user clicked Stop while no page could take it: the next page that goes on with the recording saves it */
  stopRequested?: boolean;
  frameCount: number;
  truncated: boolean;
  truncatedBy?: "frames" | "size";
  /** Bytes of the stored frame images, for the size limit */
  bytes?: number;
  /** Frames skipped because the tab was in the background, and captures that failed: why a GIF can be empty */
  skipped?: number;
  failed?: number;
  /** Number of the next frame; frameCount drops when timer frames are thinned out, the numbering never does */
  nextSequence?: number;
  /** Current pause between timer frames: doubled each time a long recording is thinned out */
  tickMs?: number;
  thinned?: boolean;
  /** AGENT: the folder the MCP server writes the GIF into */
  agentGifDir?: string;
  /** How actions are drawn; default POINTER */
  style?: GifCueStyle;
}

export interface StoredFrame {
  key: string;
  sessionId: string;
  meta: GifStoredFrame;
  image: Blob;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(SESSIONS, { keyPath: "id" });
        request.result.createObjectStore(FRAMES, { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

const requestResult = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const transactionDone = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });

const frameKey = (sessionId: string, sequence: number) => `${sessionId}:${String(sequence).padStart(6, "0")}`;
const frameRange = (sessionId: string) => IDBKeyRange.bound(`${sessionId}:`, `${sessionId}:￿`);

export async function saveSession(session: StoredSession): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction(SESSIONS, "readwrite");
  transaction.objectStore(SESSIONS).put(session);
  await transactionDone(transaction);
}

export async function getSession(id: string): Promise<StoredSession | null> {
  const db = await openDb();
  const found = await requestResult(db.transaction(SESSIONS).objectStore(SESSIONS).get(id));
  return (found as StoredSession | undefined) ?? null;
}

export async function listSessions(): Promise<StoredSession[]> {
  const db = await openDb();
  return requestResult(db.transaction(SESSIONS).objectStore(SESSIONS).getAll());
}

/** Writes the frame and the session's new counters in one transaction */
export async function addFrame(session: StoredSession, meta: GifStoredFrame, image: Blob): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction([SESSIONS, FRAMES], "readwrite");
  const record: StoredFrame = { key: frameKey(session.id, meta.sequence), sessionId: session.id, meta, image };
  transaction.objectStore(FRAMES).put(record);
  transaction.objectStore(SESSIONS).put(session);
  await transactionDone(transaction);
}

/** The frames of a session in capture order */
export async function readFrames(sessionId: string): Promise<StoredFrame[]> {
  const db = await openDb();
  return requestResult(db.transaction(FRAMES).objectStore(FRAMES).getAll(frameRange(sessionId)));
}

export async function deleteSession(sessionId: string): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction([SESSIONS, FRAMES], "readwrite");
  transaction.objectStore(FRAMES).delete(frameRange(sessionId));
  transaction.objectStore(SESSIONS).delete(sessionId);
  await transactionDone(transaction);
}

/**
 * Deletes every second timer frame of a session (frames of actions are all kept), so a long recording fits the
 * frame limit at half the frame rate. Returns how many frames and bytes were removed.
 */
export async function thinTickFrames(sessionId: string): Promise<{ removed: number; bytes: number }> {
  const frames = await readFrames(sessionId);
  const ticks = frames.filter((frame) => frame.meta.kind === GifFrameKind.TICK);
  const doomed = ticks.filter((_frame, index) => index % 2 === 1);
  if (doomed.length === 0) return { removed: 0, bytes: 0 };
  const db = await openDb();
  const transaction = db.transaction(FRAMES, "readwrite");
  doomed.forEach((frame) => transaction.objectStore(FRAMES).delete(frame.key));
  await transactionDone(transaction);
  return { removed: doomed.length, bytes: doomed.reduce((sum, frame) => sum + frame.image.size, 0) };
}

/** Removes the sessions nobody finished */
export async function purgeStaleSessions(now: number = Date.now()): Promise<void> {
  const sessions = await listSessions();
  await Promise.all(sessions.filter((s) => now - s.createdAt > STALE_SESSION_MS).map((s) => deleteSession(s.id)));
}
