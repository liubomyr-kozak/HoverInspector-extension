import { AgentGifStatus, type AgentGifReport } from "@entrypoints/core/mcp/types";

/**
 * The GIF of the AI agent's run in this page, reported by get_scenario_run. The page never downloads it: the bytes
 * go to the MCP server once, which writes the file into `dir` and reports its path. A run that continues on another
 * page reports there (the folder travels in the execution session or the draft run marker).
 */
let report: AgentGifReport | null = null;

/** A new run: forget the previous GIF; `dir` is set when the agent asked for a recording */
export function beginAgentGif(dir: string | null) {
  report = dir ? { status: AgentGifStatus.RECORDING, dir } : null;
}

export function markAgentGifEncoding(dir: string) {
  report = { status: AgentGifStatus.ENCODING, dir };
}

export function setAgentGifReady(dir: string, file: string, base64: string, note: string | null) {
  report = { status: AgentGifStatus.READY, dir, file, base64, ...(note ? { note } : {}) };
}

export function failAgentGif(dir: string, error: string) {
  report = { status: AgentGifStatus.FAILED, dir, error };
}

/** The current report; the GIF bytes are handed over only once, later answers name the file only */
export function takeAgentGifReport(): AgentGifReport | null {
  const current = report;
  if (report?.base64) {
    const { base64: _handedOver, ...rest } = report;
    report = rest;
  }
  return current;
}
