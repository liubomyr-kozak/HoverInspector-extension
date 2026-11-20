import { toast } from "react-toastify";
import {
  cancelGifRecording,
  finishGifRecording,
  getLastGifFailure,
  isGifRecordingActive,
} from "@entrypoints/shared/gifRecording/client";
import { gifGapsNote, gifTruncationNote } from "@entrypoints/shared/gifRecording/messages";
import { downloadGif } from "@entrypoints/shared/gifRecording/download";
import { getGifFilename } from "@entrypoints/shared/gifRecording/filename";
import { failAgentGif, markAgentGifEncoding, setAgentGifReady } from "./agentGif";

/** Long enough to read the file name; the name may have no spaces, so it wraps anywhere */
const SAVED_TOAST_OPTIONS = { autoClose: 10000, className: "[overflow-wrap:anywhere]" };

/**
 * Ends the GIF recording of this tab: encodes the GIF in the background and saves it. Never throws. The name goes
 * into the file name (see getGifFilename); "clicks" is used when it has no letters.
 * With `agentGifDir` (a run an AI agent started through MCP) nothing is downloaded: the GIF waits for the MCP
 * server, which writes it into that folder (see agentGif.ts).
 */
export async function saveRecordedGif(name: string, agentGifDir?: string): Promise<void> {
  if (!isGifRecordingActive()) {
    if (agentGifDir) failAgentGif(agentGifDir, "The GIF recording was not running when the run ended");
    return;
  }
  if (agentGifDir) markAgentGifEncoding(agentGifDir);
  const gif = await finishGifRecording();
  if (!gif) {
    // The client knows why (tab in the background, screenshots refused, too large...)
    const reason = getLastGifFailure() ?? "The GIF could not be saved";
    if (agentGifDir) failAgentGif(agentGifDir, reason);
    toast.error(reason);
    return;
  }
  const file = getGifFilename(name, new Date());
  const note = (gif.truncated ? gifTruncationNote(gif.truncatedBy) : null) ?? gifGapsNote(gif.skipped, gif.failed);
  if (agentGifDir) {
    setAgentGifReady(agentGifDir, file, gif.base64, note);
    // Not "saved": the MCP server writes the file when the agent next asks for the run
    toast.success("GIF built; the AI agent will save it");
    return;
  }
  try {
    downloadGif(gif.bytes, file);
    // Only the file name: <a download> does not tell where the browser put the file
    const saved = `GIF saved to Downloads: ${file}`;
    // A GIF with gaps is still saved, but the user is told why it is incomplete
    if (note) toast.warning(`${saved}. ${note}`, SAVED_TOAST_OPTIONS);
    else toast.success(saved, SAVED_TOAST_OPTIONS);
  } catch (error) {
    console.error("Failed to download the GIF", error);
    toast.error("The GIF could not be saved");
  }
}

/** Drops the recording of this tab without saving anything (the run was stopped by the user) */
export async function discardRecordedGif(): Promise<void> {
  await cancelGifRecording();
}
