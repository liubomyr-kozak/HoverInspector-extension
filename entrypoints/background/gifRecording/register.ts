import {
  parseFrameRequest,
  parseGifEnvelope,
  parseIndicatorRequest,
  parseSessionRequest,
  parseStartRequest,
  parseStatusRequest,
} from "@entrypoints/shared/gifRecording/messages";
import {
  GifFrameKind,
  GifMessage,
  GifRecordingMode,
  type GifFinishResult,
  type GifFrameResult,
  type GifIndicatorResult,
  type GifOkResult,
  type GifStatusResult,
} from "@entrypoints/shared/gifRecording/types";
import { GifCueMessage } from "@entrypoints/shared/gifRecording/cueMessages";
import { GIF_MAX_TICK_MS, GIF_TICK_MS } from "@entrypoints/shared/gifRecording/timing";
import { captureTabImage, enqueueCapture, type CaptureHooks } from "./capture";
import { bytesToBase64, composeGif } from "./composer";
import { BACKGROUND_GIF_KEY } from "@entrypoints/core/constants/gifRecording";
import { attachDebugger, canUseDebugger, detachUnusedDebuggers } from "./debuggerCapture";
import {
  addFrame,
  deleteSession,
  getSession,
  listSessions,
  purgeStaleSessions,
  readFrames,
  saveSession,
  thinTickFrames,
  type StoredSession,
} from "./frameStore";
import { setRecordingBadge } from "./recordingBadge";

/**
 * Background side of GIF recording. A session is keyed by its id and holds frames in IndexedDB; the tab each
 * frame comes from is the sender's, so a scenario run that is handed over to another tab (see automationTabs.ts)
 * keeps recording into the same session. Manual and agent sessions are bound to the tab that started them.
 * Besides the frames of actions, the page's timer asks for a frame every GIF_TICK_MS, so the GIF shows everything.
 */

/**
 * Frames kept per recording. Timer frames beyond it are thinned out (every second one dropped, the timer slowed
 * down); only a recording made of action frames alone stops capturing and ends early.
 */
export const MAX_FRAMES = 300;
/** Stored frame images are PNGs; beyond this many bytes the recording stops capturing */
export const MAX_FRAME_BYTES = 200 * 1024 * 1024;
/** The GIF travels to the page as base64 in one runtime message (limit 64 MiB); above this it would not arrive */
export const MAX_GIF_BYTES = 40 * 1024 * 1024;

const INVALID: GifOkResult = { ok: false, error: "invalid-request" };

/** Manual and agent recordings belong to one tab; a scenario run may move on to another tab */
const isTabBound = (mode: GifRecordingMode) => mode === GifRecordingMode.MANUAL || mode === GifRecordingMode.AGENT;

const overLimit = (session: StoredSession) => session.frameCount >= MAX_FRAMES || (session.bytes ?? 0) >= MAX_FRAME_BYTES;

/**
 * A long recording keeps going at half the frame rate: every second timer frame is dropped and the timer slows
 * down. A session with no timer frames left to drop is returned unchanged (it then stops at the limit).
 */
async function thinOut(session: StoredSession): Promise<StoredSession> {
  const { removed, bytes } = await thinTickFrames(session.id);
  if (removed === 0) return session;
  const tickMs = Math.min((session.tickMs ?? GIF_TICK_MS) * 2, GIF_MAX_TICK_MS);
  console.info(`GIF recording: dropped ${removed} timer frames, one frame every ${tickMs} ms from now on`);
  const thinned: StoredSession = {
    ...session,
    frameCount: session.frameCount - removed,
    bytes: Math.max(0, (session.bytes ?? 0) - bytes),
    tickMs,
    thinned: true,
  };
  await saveSession(thinned);
  return thinned;
}

/** Only this extension's content scripts, from a real tab, may drive a recording */
function senderTabId(sender: chrome.runtime.MessageSender): number | null {
  if (sender.id !== chrome.runtime.id) return null;
  return sender.tab?.id ?? null;
}

async function startSession(data: unknown, sender: chrome.runtime.MessageSender): Promise<GifOkResult> {
  const request = parseStartRequest(data);
  const tabId = senderTabId(sender);
  if (!request || tabId === null) return INVALID;
  await purgeStaleSessions();
  if (isTabBound(request.mode)) {
    // One manual (or agent) recording per tab
    const sessions = await listSessions();
    await Promise.all(sessions.filter((s) => s.mode === request.mode && s.tabId === tabId).map((s) => deleteSession(s.id)));
  }
  await saveSession({
    id: request.sessionId,
    mode: request.mode,
    tabId,
    createdAt: Date.now(),
    frameCount: 0,
    truncated: false,
    bytes: 0,
    skipped: 0,
    failed: 0,
    nextSequence: 0,
    tickMs: GIF_TICK_MS,
    ...(request.agentGifDir ? { agentGifDir: request.agentGifDir } : {}),
    ...(request.style ? { style: request.style } : {}),
  });
  await startDebugging(tabId);
  return { ok: true };
}

/**
 * Attached before the first frame: the browser's "started debugging" bar takes space from the page, so every frame
 * of the recording has the same size. A failure only means this recording uses the visible-tab capture.
 */
async function startDebugging(tabId: number): Promise<void> {
  try {
    if (await canUseDebugger()) await attachDebugger(tabId);
  } catch (error) {
    console.warn("GIF recording: could not attach the debugger, frames need the tab in front", error);
  }
}

/** Detaches from every tab no saved recording points at, so the "started debugging" bar goes away */
async function releaseIdleTabs(): Promise<void> {
  try {
    const sessions = await listSessions();
    await detachUnusedDebuggers(new Set(sessions.map((s) => s.tabId)));
  } catch (error) {
    console.warn("GIF recording: could not end the debugging session", error);
  }
}

/** Time for the page to repaint without the cue before the screenshot: about five frames at 60 Hz */
export const CUE_REPAINT_MS = 80;

/**
 * The live replay cue is on screen during a recording; the page takes it away just for the screenshot, because the
 * GIF draws its own pointer. A tab that does not answer (navigating, no content script) must not fail the capture.
 */
function cueHooks(tabId: number): CaptureHooks {
  const send = (type: GifCueMessage) =>
    chrome.tabs.sendMessage(tabId, { type }, { frameId: 0 }).then(
      () => undefined,
      () => undefined,
    );
  return {
    // The answer cannot be trusted as "the cue is gone": another listener in the page (webext-core) may answer first
    // with an error, long before the page has repainted. A fixed pause of a few frames after the message is what counts.
    before: async () => {
      await send(GifCueMessage.HIDE);
      await new Promise<void>((resolve) => setTimeout(resolve, CUE_REPAINT_MS));
    },
    after: () => send(GifCueMessage.SHOW),
  };
}

function captureFrame(data: unknown, sender: chrome.runtime.MessageSender): Promise<GifFrameResult> {
  const request = parseFrameRequest(data);
  const tabId = senderTabId(sender);
  if (!request || tabId === null) return Promise.resolve(INVALID);
  // Frames are numbered inside the queue, so two quick requests never get the same number
  return enqueueCapture(async (): Promise<GifFrameResult> => {
    let session = await getSession(request.sessionId);
    if (!session) return { ok: false, error: "unknown-session" };
    if (isTabBound(session.mode) && session.tabId !== tabId) return { ok: false, error: "wrong-tab" };
    if (overLimit(session)) session = await thinOut(session);
    const truncatedBy = session.frameCount >= MAX_FRAMES ? "frames" : (session.bytes ?? 0) >= MAX_FRAME_BYTES ? "size" : null;
    if (truncatedBy) {
      if (!session.truncated) {
        console.warn(`GIF recording: stopped capturing at ${session.frameCount} frames (${truncatedBy} limit)`);
        await saveSession({ ...session, truncated: true, truncatedBy });
      }
      return { ok: true, captured: false, truncated: true, reason: `${truncatedBy}-limit` };
    }
    let outcome;
    try {
      // A timer frame is only taken while no replay pointer is on screen (the page checks), so it needs no hiding
      outcome = await captureTabImage(tabId, request.kind === GifFrameKind.TICK ? undefined : cueHooks(tabId));
    } catch (error) {
      // The session stays alive: one failed capture must not end the recording
      console.error("GIF recording: a frame could not be captured", error);
      await saveSession({ ...session, failed: (session.failed ?? 0) + 1 });
      return { ok: true, captured: false, reason: "capture-failed" };
    }
    if ("skipped" in outcome) {
      console.warn(`GIF recording: frame skipped, the tab ${tabId} is not the active tab of its window`);
      await saveSession({ ...session, skipped: (session.skipped ?? 0) + 1 });
      return { ok: true, captured: false, reason: outcome.skipped };
    }
    const shot = outcome.image;
    if (session.frameCount === 0) {
      // The real capture size decides how sharp the GIF can be; it differs from the CSS viewport by zoom and pixel ratio
      console.info(`GIF recording: first frame is ${shot.width}x${shot.height} px, viewport ${request.viewport.width} CSS px`);
    }
    const capturedAt = Date.now();
    const { sessionId: _sessionId, ...frame } = request;
    const sequence = session.nextSequence ?? session.frameCount;
    await addFrame(
      // tabId follows a scenario run into the tab a step opened, so a click on that tab's icon finds the recording
      { ...session, tabId, frameCount: session.frameCount + 1, nextSequence: sequence + 1, bytes: (session.bytes ?? 0) + shot.image.size },
      { ...frame, sequence, imageWidth: shot.width, imageHeight: shot.height, capturedAt },
      shot.image,
    );
    // The run moved on to another tab: the old one no longer needs the debugger
    if (session.tabId !== tabId) await releaseIdleTabs();
    return { ok: true, captured: true, tickMs: session.tickMs ?? GIF_TICK_MS };
  }).catch((error): GifFrameResult => {
    console.error("GIF recording: a frame request failed", error);
    return { ok: false, error: "capture-failed" };
  });
}

async function finishSession(data: unknown, sender: chrome.runtime.MessageSender): Promise<GifFinishResult> {
  const request = parseSessionRequest(data);
  if (!request || senderTabId(sender) === null) return INVALID;
  try {
    // Behind the queued captures, so a frame requested just before finishing is included
    const session = await enqueueCapture(() => getSession(request.sessionId));
    if (!session) return { ok: false, error: "unknown-session" };
    const frames = await readFrames(session.id);
    if (frames.length === 0) {
      // Say why nothing was captured, so the user is told
      const error = (session.skipped ?? 0) > 0 ? "tab-in-background" : (session.failed ?? 0) > 0 ? "capture-failed" : "no-frames";
      console.warn(`GIF recording: session ${session.id} has no frames (${error})`);
      return { ok: false, error };
    }
    const bytes = await composeGif(session.mode, frames, session.style);
    if (!bytes) return { ok: false, error: "no-frames" };
    if (bytes.length > MAX_GIF_BYTES) {
      console.error(`GIF recording: the GIF is ${bytes.length} bytes, too large to hand over`);
      return { ok: false, error: "too-large" };
    }
    return {
      ok: true,
      base64: bytesToBase64(bytes),
      frameCount: frames.length,
      truncated: session.truncated,
      truncatedBy: session.truncatedBy,
      skipped: session.skipped ?? 0,
      failed: session.failed ?? 0,
      thinned: session.thinned === true,
      ...(session.agentGifDir ? { agentGifDir: session.agentGifDir } : {}),
    };
  } catch (error) {
    console.error("GIF recording: the GIF could not be built", error);
    return { ok: false, error: "encode-failed" };
  } finally {
    await deleteSession(request.sessionId).catch(() => undefined);
    await releaseIdleTabs();
  }
}

async function cancelSession(data: unknown, sender: chrome.runtime.MessageSender): Promise<GifOkResult> {
  const request = parseSessionRequest(data);
  if (!request || senderTabId(sender) === null) return INVALID;
  await enqueueCapture(() => deleteSession(request.sessionId));
  await releaseIdleTabs();
  return { ok: true };
}

async function sessionStatus(data: unknown, sender: chrome.runtime.MessageSender): Promise<GifStatusResult> {
  const request = parseStatusRequest(data);
  const tabId = senderTabId(sender);
  if (!request || tabId === null) return { active: false };
  const sessions = await listSessions();
  const found = sessions.find((s) => s.mode === request.mode && s.tabId === tabId);
  return found ? { active: true, sessionId: found.id } : { active: false };
}

/**
 * The content script of a tab says whether it records; its toolbar icon shows "REC" meanwhile. The answer tells a
 * page that goes on with a recording whether the user asked to stop it while no page could take the click.
 */
async function setIndicator(data: unknown, sender: chrome.runtime.MessageSender): Promise<GifIndicatorResult> {
  const request = parseIndicatorRequest(data);
  const tabId = senderTabId(sender);
  if (!request || tabId === null || sender.frameId !== 0) return INVALID;
  await setRecordingBadge(tabId, request.on);
  const session = request.sessionId ? await getSession(request.sessionId) : null;
  return { ok: true, stopRequested: session?.stopRequested === true };
}

export function registerGifRecording() {
  // Plain runtime messages, not webext-core: its listener answers every message it does not know with an error
  // that can beat the real answer. Anything outside the GIF protocol is ignored here (no return value).
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    const envelope = parseGifEnvelope(message);
    if (!envelope) return false;
    let answer: Promise<unknown>;
    switch (envelope.type) {
      case GifMessage.START:
        answer = startSession(envelope.data, sender);
        break;
      case GifMessage.FRAME:
        answer = captureFrame(envelope.data, sender);
        break;
      case GifMessage.FINISH:
        answer = finishSession(envelope.data, sender);
        break;
      case GifMessage.CANCEL:
        answer = cancelSession(envelope.data, sender);
        break;
      case GifMessage.STATUS:
        answer = sessionStatus(envelope.data, sender);
        break;
      case GifMessage.INDICATOR:
        answer = setIndicator(envelope.data, sender);
        break;
    }
    answer.then(sendResponse, (error) => {
      console.error("GIF recording: a message failed", error);
      sendResponse(INVALID);
    });
    // The answer is sent asynchronously
    return true;
  });

  // A closed tab ends its manual or agent recording; scenario sessions are left for the next tab of the run
  chrome.tabs.onRemoved.addListener((tabId) => {
    listSessions()
      .then((sessions) => Promise.all(sessions.filter((s) => isTabBound(s.mode) && s.tabId === tabId).map((s) => deleteSession(s.id))))
      .then(releaseIdleTabs)
      .catch((error) => console.warn("GIF recording: could not clean up a closed tab", error));
  });

  // Turning "Record GIFs in background tabs" off ends the debugging sessions at once; recordings go on in front
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[BACKGROUND_GIF_KEY] || changes[BACKGROUND_GIF_KEY].newValue === true) return;
    detachUnusedDebuggers(new Set()).catch((error) => console.warn("GIF recording: could not end the debugging sessions", error));
  });

  purgeStaleSessions()
    .then(releaseIdleTabs)
    .catch((error) => console.warn("GIF recording: could not purge old recordings", error));
}
