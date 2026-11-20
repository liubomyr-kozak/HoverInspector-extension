import { browser } from "wxt/browser";
import { toast } from "react-toastify";
import { adoptGifRecording } from "@entrypoints/shared/gifRecording/client";
import { isSessionId } from "@entrypoints/shared/gifRecording/messages";
import { GifRecordingMode } from "@entrypoints/shared/gifRecording/types";
import { saveRecordedGif } from "./saveRecordedGif";

/**
 * A draft ("Play with GIF") runs on one page only. When one of its steps changes the page, the run ends there,
 * so the next page finishes the GIF with what was captured. This marker, kept in extension storage, tells it so.
 */
export const DRAFT_RUN_MARKER_KEY = "automationDraftGifRun";
/** A marker older than this belongs to a run that was abandoned */
export const DRAFT_RUN_MARKER_MAX_AGE_MS = 10 * 60 * 1000;

export interface DraftRunMarker {
  sessionId: string;
  title: string;
  startedAt: number;
  /** An AI agent's run: the folder the MCP server writes the GIF into (see agentGif.ts) */
  agentGifDir?: string;
}

/** Only a well-formed, recent marker counts */
export function parseDraftRunMarker(value: unknown, now: number = Date.now()): DraftRunMarker | null {
  if (typeof value !== "object" || value === null) return null;
  const { sessionId, title, startedAt, agentGifDir } = value as Record<string, unknown>;
  if (!isSessionId(sessionId) || typeof title !== "string" || typeof startedAt !== "number") return null;
  if (now - startedAt > DRAFT_RUN_MARKER_MAX_AGE_MS || startedAt > now + 1000) return null;
  return { sessionId, title, startedAt, ...(typeof agentGifDir === "string" && agentGifDir ? { agentGifDir } : {}) };
}

export async function saveDraftRunMarker(marker: DraftRunMarker): Promise<void> {
  try {
    await browser.storage.local.set({ [DRAFT_RUN_MARKER_KEY]: marker });
  } catch (error) {
    console.warn("Could not remember the draft GIF run", error);
  }
}

export async function clearDraftRunMarker(): Promise<void> {
  try {
    await browser.storage.local.remove(DRAFT_RUN_MARKER_KEY);
  } catch (error) {
    console.warn("Could not clear the draft GIF run", error);
  }
}

/** On page load: ends the GIF of a draft run that left its page, with the frames captured so far */
export async function finishInterruptedDraftGif(): Promise<void> {
  try {
    const stored = await browser.storage.local.get(DRAFT_RUN_MARKER_KEY);
    const marker = parseDraftRunMarker(stored[DRAFT_RUN_MARKER_KEY]);
    await clearDraftRunMarker();
    if (!marker) return;
    toast.info("The page changed, so the draft run and its GIF end here");
    adoptGifRecording(marker.sessionId, GifRecordingMode.SCENARIO);
    await saveRecordedGif(marker.title, marker.agentGifDir);
  } catch (error) {
    console.warn("Could not finish the GIF of the draft run", error);
  }
}
