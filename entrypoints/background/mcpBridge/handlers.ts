import { browser } from "wxt/browser";

import { MCP_BRIDGE_PROTOCOL } from "@entrypoints/core/mcp/protocol";
import { AGENT_GIF_DIR_PARAM, BridgeMethod, ContentMethod, type BridgeParams } from "@entrypoints/core/mcp/types";

import { optionalBoolean, optionalString, requireString } from "./params";
import { parseSteps } from "./scenarioInput";
import { getConsoleLogs, getNetworkRequest, getNetworkRequests } from "./captureTools";
import { callContent, clearAnnotations, listTabs, takeScreenshot } from "./tabTools";
import {
  compareCssSnapshots,
  getCssSnapshot,
  getDesignTheme,
  getLiveWatchPatterns,
  getScenario,
  listCssSnapshots,
  listScenarios,
  readScenario,
  saveScenario,
} from "./storageTools";

type Handler = (params: BridgeParams) => Promise<unknown>;

const HANDLERS: Record<BridgeMethod, Handler> = {
  [BridgeMethod.STATUS]: async () => ({
    protocol: MCP_BRIDGE_PROTOCOL,
    extensionVersion: browser.runtime.getManifest().version,
    methods: Object.values(BridgeMethod),
  }),
  [BridgeMethod.LIST_TABS]: async () => ({ tabs: await listTabs() }),
  [BridgeMethod.TAKE_SCREENSHOT]: takeScreenshot,
  [BridgeMethod.ANNOTATE]: (params) => callContent(params, ContentMethod.ANNOTATE),
  [BridgeMethod.CLEAR_ANNOTATIONS]: clearAnnotations,
  // Only a visible tab can be filmed
  [BridgeMethod.START_GIF_RECORDING]: (params) => callContent(params, ContentMethod.START_GIF_RECORDING, true),
  [BridgeMethod.STOP_GIF_RECORDING]: (params) => callContent(params, ContentMethod.STOP_GIF_RECORDING),
  [BridgeMethod.GET_PAGE_INFO]: (params) => callContent(params, ContentMethod.GET_PAGE_INFO),
  [BridgeMethod.AUDIT_DESIGN]: (params) => callContent(params, ContentMethod.AUDIT_DESIGN),
  [BridgeMethod.GET_DESIGN_THEME]: getDesignTheme,
  [BridgeMethod.LIST_CSS_SNAPSHOTS]: listCssSnapshots,
  [BridgeMethod.GET_CSS_SNAPSHOT]: getCssSnapshot,
  [BridgeMethod.CAPTURE_CSS_SNAPSHOT]: (params) => callContent(params, ContentMethod.CAPTURE_CSS_SNAPSHOT),
  [BridgeMethod.COMPARE_CSS_SNAPSHOTS]: compareCssSnapshots,
  [BridgeMethod.LIST_SCENARIOS]: listScenarios,
  [BridgeMethod.GET_SCENARIO]: getScenario,
  [BridgeMethod.SAVE_SCENARIO]: saveScenario,
  // The page plays the scenario; it gets the saved version so an edit made through MCP is played as is
  [BridgeMethod.RUN_SCENARIO]: async (params) => {
    const scenarioId = requireString(params, "scenarioId");
    const scenario = await readScenario(scenarioId);
    const recordGif = optionalBoolean(params, "recordGif") === true;
    return callContent({ ...params, scenarioId, scenario, recordGif }, ContentMethod.RUN_SCENARIO, recordGif);
  },
  // One-off steps: played at once on the page, never saved as a scenario
  [BridgeMethod.RUN_STEPS]: (params) => {
    const steps = parseSteps(params.steps);
    const recordGif = optionalBoolean(params, "recordGif") === true;
    const title = optionalString(params, "title") || "AI agent";
    // The folder the MCP server writes the GIF into; the page then downloads nothing
    const agentGifDir = optionalString(params, AGENT_GIF_DIR_PARAM);
    return callContent(
      {
        tabId: params.tabId,
        steps,
        recordGif,
        title,
        gifStyle: params.gifStyle,
        ...(agentGifDir ? { [AGENT_GIF_DIR_PARAM]: agentGifDir } : {}),
      },
      ContentMethod.RUN_STEPS,
      recordGif,
    );
  },
  [BridgeMethod.GET_SCENARIO_RUN]: (params) => callContent(params, ContentMethod.GET_SCENARIO_RUN),
  [BridgeMethod.GET_LIVE_WATCH_PATTERNS]: getLiveWatchPatterns,
  [BridgeMethod.GET_CONSOLE_LOGS]: getConsoleLogs,
  [BridgeMethod.GET_NETWORK_REQUESTS]: getNetworkRequests,
  [BridgeMethod.GET_NETWORK_REQUEST]: getNetworkRequest,
};

export function handleBridgeRequest(method: BridgeMethod, params: BridgeParams): Promise<unknown> {
  return HANDLERS[method](params);
}
