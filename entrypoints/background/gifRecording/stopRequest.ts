import {
  getSessionOwner,
  loadExecutionHandoff,
  loadExecutionSession,
} from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/executionSession";
import { enqueueCapture } from "./capture";
import { listSessions, saveSession, STALE_SESSION_MS } from "./frameStore";

/**
 * Notes on the recordings a tab owns that the user asked to stop them. Kept with the session, so it survives a
 * restart of the service worker and waits for whichever page goes on with the recording. Resolves to null when the
 * tab owns no recording, else to whether every one of them had been asked to stop before.
 */
export function requestStopForTab(tabId: number): Promise<{ alreadyRequested: boolean } | null> {
  // In the capture queue: a frame being stored writes the whole session and would drop the note
  return enqueueCapture(async () => {
    const [sessions, playback, handoff] = await Promise.all([listSessions(), loadExecutionSession(), loadExecutionHandoff()]);
    const owned = sessions.filter((session) => {
      if (Date.now() - session.createdAt > STALE_SESSION_MS) return false;
      // A scenario that was handed over to another tab belongs there, also before that tab stored a frame
      const handedTo = playback?.recordingId === session.id ? getSessionOwner(playback, handoff) : null;
      return (handedTo ?? session.tabId) === tabId;
    });
    if (owned.length === 0) return null;
    const waiting = owned.filter((session) => !session.stopRequested);
    await Promise.all(waiting.map((session) => saveSession({ ...session, stopRequested: true })));
    return { alreadyRequested: waiting.length === 0 };
  });
}
