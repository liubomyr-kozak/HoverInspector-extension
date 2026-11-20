/**
 * Messages between the Hover Inspector MCP server (a local Node process started by an AI agent's MCP
 * client) and the extension's background service worker. They travel as JSON over a WebSocket that the
 * extension opens to 127.0.0.1 while the bridge is turned on.
 */

/** Every operation the extension answers. MCP tool names are derived from these values. */
export enum BridgeMethod {
  STATUS = "status",
  LIST_TABS = "list_tabs",
  TAKE_SCREENSHOT = "take_screenshot",
  ANNOTATE = "annotate",
  CLEAR_ANNOTATIONS = "clear_annotations",
  START_GIF_RECORDING = "start_gif_recording",
  STOP_GIF_RECORDING = "stop_gif_recording",
  GET_PAGE_INFO = "get_page_info",
  AUDIT_DESIGN = "audit_design",
  GET_DESIGN_THEME = "get_design_theme",
  LIST_CSS_SNAPSHOTS = "list_css_snapshots",
  GET_CSS_SNAPSHOT = "get_css_snapshot",
  CAPTURE_CSS_SNAPSHOT = "capture_css_snapshot",
  COMPARE_CSS_SNAPSHOTS = "compare_css_snapshots",
  LIST_SCENARIOS = "list_scenarios",
  GET_SCENARIO = "get_scenario",
  SAVE_SCENARIO = "save_scenario",
  RUN_SCENARIO = "run_scenario",
  RUN_STEPS = "run_steps",
  GET_SCENARIO_RUN = "get_scenario_run",
  GET_LIVE_WATCH_PATTERNS = "get_live_watch_patterns",
  GET_CONSOLE_LOGS = "get_console_logs",
  GET_NETWORK_REQUESTS = "get_network_requests",
  GET_NETWORK_REQUEST = "get_network_request",
}

/** Operations that need the page itself, so the background forwards them to the content script */
export enum ContentMethod {
  GET_PAGE_INFO = "get_page_info",
  AUDIT_DESIGN = "audit_design",
  CAPTURE_CSS_SNAPSHOT = "capture_css_snapshot",
  RUN_SCENARIO = "run_scenario",
  RUN_STEPS = "run_steps",
  GET_SCENARIO_RUN = "get_scenario_run",
  ANNOTATE = "annotate",
  CLEAR_ANNOTATIONS = "clear_annotations",
  START_GIF_RECORDING = "start_gif_recording",
  STOP_GIF_RECORDING = "stop_gif_recording",
  /** take_screenshot: hide the extension's UI (not the annotations) until RESTORE_UI_AFTER_SCREENSHOT */
  HIDE_UI_FOR_SCREENSHOT = "hide_ui_for_screenshot",
  RESTORE_UI_AFTER_SCREENSHOT = "restore_ui_after_screenshot",
}

/** Colour of an annotation drawn by the annotate tool */
export enum AnnotationTone {
  HIGHLIGHT = "highlight",
  ERROR = "error",
  WARNING = "warning",
  SUCCESS = "success",
}

/** annotate: whether the new annotations replace the ones on the page or are added to them */
export enum AnnotationMode {
  REPLACE = "replace",
  APPEND = "append",
}

/** The page's answer to HIDE_UI_FOR_SCREENSHOT */
export interface ScreenshotUiHidden {
  hidden: boolean;
  /** CSS pixels: the logo is sized from the image width divided by this, like on a GIF frame */
  viewportWidth: number;
}

export type BridgeParams = Record<string, unknown>;

/** Server -> extension */
export interface BridgeRequest {
  type: "request";
  id: string;
  method: BridgeMethod;
  params: BridgeParams;
}

export interface BridgeSuccess {
  type: "response";
  id: string;
  ok: true;
  result: unknown;
}

export interface BridgeFailure {
  type: "response";
  id: string;
  ok: false;
  error: string;
}

/** Extension -> server, the answer to one request */
export type BridgeResponse = BridgeSuccess | BridgeFailure;

/** Extension -> server, first message after the socket opens */
export interface BridgeHello {
  type: "hello";
  protocol: string;
  extensionVersion: string;
}

/** Extension -> server, keeps the service worker (and the socket) alive while the bridge is on */
export interface BridgePing {
  type: "ping";
}

export type ExtensionToServerMessage = BridgeHello | BridgeResponse | BridgePing;

/** What the content script receives from the background */
export interface ContentCall {
  method: ContentMethod;
  params: BridgeParams;
}

export type ContentCallResult = { ok: true; result: unknown } | { ok: false; error: string };

/**
 * The GIF of a run an AI agent started with recordGif. The MCP server (or CLI) writes the file itself, so the
 * browser downloads nothing: no download prompt or blocked automatic download can lose it.
 */
export enum AgentGifStatus {
  RECORDING = "recording",
  /** The run is over and the background is building the GIF */
  ENCODING = "encoding",
  /** Built; the page hands the bytes to the MCP server (only the server sees this status) */
  READY = "ready",
  /** Written by the MCP server: `path` is the file */
  SAVED = "saved",
  FAILED = "failed",
}

/** Param the MCP server adds to run_scenario / run_steps: the absolute folder it will write the GIF into */
export const AGENT_GIF_DIR_PARAM = "agentGifDir";

/** `gif` in get_scenario_run */
export interface AgentGifReport {
  status: AgentGifStatus;
  /** Absolute folder chosen by the MCP server when the run started */
  dir: string;
  /** File name inside `dir` */
  file?: string;
  /** READY, first answer only: the GIF bytes for the MCP server to write */
  base64?: string;
  /** SAVED: absolute path of the written file */
  path?: string;
  /** SAVED: file size */
  bytes?: number;
  /** Why the GIF is incomplete (frame limit, frames skipped) */
  note?: string;
  /** FAILED: why there is no GIF */
  error?: string;
}

/** Saved in browser.storage.local under MCP_BRIDGE_SETTINGS_KEY */
export interface McpBridgeSettings {
  enabled: boolean;
  port: number;
}

export enum McpBridgeState {
  OFF = "off",
  /** Turned on, no MCP server is listening yet: the extension keeps retrying */
  WAITING = "waiting",
  CONNECTED = "connected",
}

/**
 * Written by the background under MCP_AGENT_ACTIVITY_KEY at every agent request, so the launcher can show that
 * an AI agent is using the extension and what it is doing
 */
export interface McpAgentActivity {
  method: BridgeMethod;
  /** The request asked for a GIF recording */
  recordGif: boolean;
  /** Time of the last request start or end */
  at: number;
}

/** Written by the background under MCP_BRIDGE_STATUS_KEY so the settings panel can show it */
export interface McpBridgeStatus {
  state: McpBridgeState;
  port: number;
  updatedAt: number;
}
