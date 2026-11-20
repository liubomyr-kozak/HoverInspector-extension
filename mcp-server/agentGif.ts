import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";

import {
  AGENT_GIF_DIR_PARAM,
  AgentGifStatus,
  BridgeMethod,
  type AgentGifReport,
  type BridgeParams,
} from "../entrypoints/core/mcp/types";

/**
 * GIFs of the agent's runs are written here, not downloaded by the browser: a browser download can be blocked or
 * wait for a "save as" answer without the extension knowing, so the agent was told about a file that never existed.
 * The agent picks the folder with `gifDir` on run_scenario / run_steps; the path in get_scenario_run is checked on
 * disk before it is reported.
 */

/** Tool input that picks the folder (the bridge param is AGENT_GIF_DIR_PARAM, an absolute path) */
export const GIF_DIR_INPUT = "gifDir";

export const defaultGifDir = () => join(homedir(), "Downloads");

/** Only folders this process prepared are written to, whatever the page reports */
const preparedDirs = new Set<string>();

const RUN_METHODS: ReadonlySet<BridgeMethod> = new Set([BridgeMethod.RUN_SCENARIO, BridgeMethod.RUN_STEPS]);

/** The absolute folder for a GIF, created if missing: `requested` (relative to `cwd`) or the default */
function prepareDir(requested: unknown, fallback: string, cwd: string): string {
  if (requested !== undefined && (typeof requested !== "string" || requested.trim() === "")) {
    throw new Error(`"${GIF_DIR_INPUT}" must be a folder path`);
  }
  const dir = resolve(cwd, typeof requested === "string" ? requested : fallback);
  mkdirSync(dir, { recursive: true });
  preparedDirs.add(dir);
  return dir;
}

/**
 * For a run with recordGif, and for start_gif_recording: creates the folder and replaces `gifDir` by its absolute
 * path. A relative `gifDir` is taken from the current directory. Other calls are returned unchanged.
 */
export function prepareGifRun(method: BridgeMethod, params: BridgeParams, cwd: string = process.cwd()): BridgeParams {
  const records = method === BridgeMethod.START_GIF_RECORDING || (RUN_METHODS.has(method) && params.recordGif === true);
  if (!records) return params;
  const { [GIF_DIR_INPUT]: requested, ...rest } = params;
  return { ...rest, [AGENT_GIF_DIR_PARAM]: prepareDir(requested, defaultGifDir(), cwd) };
}

/**
 * stop_gif_recording: the GIF goes into `gifDir` of this call, else the folder start_gif_recording was given (kept
 * by the extension with the recording), else Downloads. The folder is prepared here because start and stop may
 * be two CLI processes. Writes the GIF and reports its path instead of its bytes.
 */
export function settleStoppedGif(result: unknown, requestedDir: unknown, cwd: string = process.cwd()): unknown {
  if (typeof result !== "object" || result === null) return result;
  const { gif } = result as { gif?: unknown };
  if (!isGifReport(gif)) return result;
  const dir = prepareDir(requestedDir, gif.dir || defaultGifDir(), cwd);
  return settleGifReport({ ...result, gif: { ...gif, dir } });
}

function isGifReport(value: unknown): value is AgentGifReport {
  if (typeof value !== "object" || value === null) return false;
  const { status, dir } = value as Record<string, unknown>;
  return Object.values(AgentGifStatus).includes(status as AgentGifStatus) && typeof dir === "string";
}

const failed = (dir: string, error: string): AgentGifReport => ({ status: AgentGifStatus.FAILED, dir, error });

/** The file of a READY report: written now (first answer, with bytes) or earlier (later answers) */
function saveReadyGif(report: AgentGifReport): AgentGifReport {
  const dir = resolve(report.dir);
  if (!preparedDirs.has(dir)) return failed(dir, "The GIF folder was not chosen by this MCP server (was it restarted?)");
  const file = report.file ? basename(report.file) : "";
  if (!file.endsWith(".gif")) return failed(dir, "The extension sent no valid GIF file name");
  const path = join(dir, file);
  try {
    if (report.base64) writeFileSync(path, Buffer.from(report.base64, "base64"));
    else if (!existsSync(path)) return failed(dir, `The GIF was handed over earlier, but ${path} does not exist`);
    const bytes = statSync(path).size;
    if (bytes === 0) return failed(dir, `${path} is empty`);
    return { status: AgentGifStatus.SAVED, dir, file, path, bytes, ...(report.note ? { note: report.note } : {}) };
  } catch (error) {
    return failed(dir, `The GIF could not be written to ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** get_scenario_run: writes a GIF the page handed over and reports its path instead of its bytes */
export function settleGifReport(result: unknown): unknown {
  if (typeof result !== "object" || result === null) return result;
  const { gif } = result as { gif?: unknown };
  if (!isGifReport(gif)) return result;
  if (gif.status !== AgentGifStatus.READY) {
    const { base64: _ignored, ...rest } = gif;
    return { ...result, gif: rest };
  }
  return { ...result, gif: saveReadyGif(gif) };
}

/** True once the GIF the run asked for is written or has failed */
export function isGifSettled(gif: unknown): boolean {
  return isGifReport(gif) && (gif.status === AgentGifStatus.SAVED || gif.status === AgentGifStatus.FAILED);
}
