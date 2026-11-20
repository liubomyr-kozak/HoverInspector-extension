import { BridgeMethod, type BridgeParams } from "../entrypoints/core/mcp/types";
import { GIF_DIR_INPUT, prepareGifRun, settleGifReport, settleStoppedGif } from "./agentGif";
import type { ExtensionBridge } from "./extensionBridge";

export interface Screenshot {
  data: string;
  mimeType: string;
  url: string;
  title: string;
  tabId: number;
  /** Hover Inspector's UI was hidden for the capture (false where it is off in the tab, or the page did not answer) */
  extensionUiHidden?: boolean;
  /** The logo is drawn in the corner */
  logo?: boolean;
  /** The tab was brought to the front for the capture */
  activated?: boolean;
}

export const isScreenshot = (value: unknown): value is Screenshot =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Screenshot).data === "string" &&
  typeof (value as Screenshot).mimeType === "string";

/**
 * One request to the extension; shared by the MCP tools and the CLI so both give the same answer. A run's GIF is
 * written to disk here (see agentGif.ts).
 */
export async function invokeTool(bridge: ExtensionBridge, method: BridgeMethod, params: BridgeParams): Promise<unknown> {
  if (method === BridgeMethod.STOP_GIF_RECORDING) {
    // The folder is this process's business, not the extension's
    const { [GIF_DIR_INPUT]: gifDir, ...rest } = params;
    return settleStoppedGif(await bridge.call(method, rest), gifDir);
  }
  const result = await bridge.call(method, prepareGifRun(method, params));
  if (method === BridgeMethod.GET_SCENARIO_RUN) return settleGifReport(result);
  return method === BridgeMethod.STATUS ? { port: bridge.port, ...(result as object) } : result;
}
