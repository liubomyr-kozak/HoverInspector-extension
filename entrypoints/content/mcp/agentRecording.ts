import { AGENT_GIF_DIR_PARAM, AgentGifStatus, type AgentGifReport, type BridgeParams } from "@entrypoints/core/mcp/types";
import {
  adoptGifRecording,
  findActiveSession,
  finishGifRecording,
  getLastGifFailure,
  isGifRecordingActive,
  startGifRecording,
} from "@entrypoints/shared/gifRecording/client";
import { getGifFilename } from "@entrypoints/shared/gifRecording/filename";
import { gifGapsNote, gifTruncationNote } from "@entrypoints/shared/gifRecording/messages";
import { GIF_TICK_MS } from "@entrypoints/shared/gifRecording/timing";
import { GifRecordingMode } from "@entrypoints/shared/gifRecording/types";
import { parseGifStyle } from "./gifStyle";

/**
 * A GIF recording an AI agent starts and stops itself (start_gif_recording / stop_gif_recording): everything that
 * happens in the tab in between is recorded, across several tool calls and page loads. The page's timer takes a
 * frame every GIF_TICK_MS; steps played meanwhile add their cursor and clicks.
 */

const DEFAULT_NAME = "agent recording";

const text = (params: BridgeParams, key: string): string | undefined => {
  const value = params[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
};

/** start_gif_recording */
export async function startAgentRecording(params: BridgeParams) {
  if (isGifRecordingActive(GifRecordingMode.AGENT)) {
    throw new Error("A GIF recording is already running in this tab: stop_gif_recording ends it");
  }
  if (isGifRecordingActive()) {
    throw new Error("Another GIF recording is running in this tab (a scenario run or the user's own recording)");
  }
  const options = { agentGifDir: text(params, AGENT_GIF_DIR_PARAM), style: parseGifStyle(params.gifStyle) };
  if (!(await startGifRecording(GifRecordingMode.AGENT, options))) {
    throw new Error("The GIF recording could not start");
  }
  return {
    recording: true,
    frameEveryMs: GIF_TICK_MS,
    note:
      "Everything in this tab is recorded now, also across page loads: run steps, annotate, wait. Keep the tab in " +
      "front. stop_gif_recording ends the recording and writes the GIF.",
  };
}

/** Takes over the agent's recording on a page that loaded after the start, before the page's own start-up did */
async function adoptAgentRecording(): Promise<boolean> {
  if (isGifRecordingActive(GifRecordingMode.AGENT)) return true;
  const sessionId = await findActiveSession(GifRecordingMode.AGENT);
  if (!sessionId) return false;
  adoptGifRecording(sessionId, GifRecordingMode.AGENT);
  return true;
}

/** Called when a page loads: an agent's recording of this tab goes on here */
export async function resumeAgentRecording(): Promise<void> {
  try {
    await adoptAgentRecording();
  } catch (error) {
    console.warn("Could not continue the AI agent's GIF recording", error);
  }
}

/** stop_gif_recording: builds the GIF and hands it to the MCP server, which writes the file */
export async function stopAgentRecording(params: BridgeParams): Promise<{ frameCount?: number; gif: AgentGifReport }> {
  if (!(await adoptAgentRecording())) {
    throw new Error("No GIF recording is running in this tab: start_gif_recording starts one");
  }
  const gif = await finishGifRecording();
  if (!gif) {
    return { gif: { status: AgentGifStatus.FAILED, dir: "", error: getLastGifFailure() ?? "The GIF could not be built" } };
  }
  const note =
    (gif.truncated ? gifTruncationNote(gif.truncatedBy) : null) ??
    gifGapsNote(gif.skipped, gif.failed) ??
    (gif.thinned ? "The recording was long, so the GIF shows fewer frames per second" : null);
  return {
    frameCount: gif.frameCount,
    gif: {
      status: AgentGifStatus.READY,
      dir: gif.agentGifDir ?? "",
      file: getGifFilename(text(params, "title") ?? DEFAULT_NAME, new Date(), true),
      base64: gif.base64,
      ...(note ? { note } : {}),
    },
  };
}
