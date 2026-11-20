import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { errorMessage } from "../entrypoints/core/mcp/protocol";
import { BridgeMethod, type BridgeParams } from "../entrypoints/core/mcp/types";
import type { ExtensionBridge } from "./extensionBridge";
import { invokeTool, isScreenshot } from "./invoke";
import { TOOL_DEFINITIONS, type ToolDefinition } from "./toolDefinitions";

const asText = (value: unknown): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

const failure = (error: unknown): CallToolResult => ({
  isError: true,
  content: [{ type: "text", text: errorMessage(error) }],
});

/**
 * Every Hover Inspector capability as an MCP tool (the list lives in toolDefinitions.ts, shared with the
 * CLI). Each tool is one request to the extension.
 */
export function registerTools(server: McpServer, bridge: ExtensionBridge) {
  const handler = (definition: ToolDefinition) => async (input: unknown) => {
    // Without an input schema the SDK passes its own context object first, not parameters
    const params: BridgeParams = definition.inputSchema ? (input as BridgeParams) : {};
    try {
      const result = await invokeTool(bridge, definition.method, params);
      if (definition.method !== BridgeMethod.TAKE_SCREENSHOT) return asText(result);
      if (!isScreenshot(result)) throw new Error("The extension returned no image");
      return {
        content: [
          { type: "image" as const, data: result.data, mimeType: result.mimeType },
          {
            type: "text" as const,
            text: JSON.stringify({
              tabId: result.tabId,
              url: result.url,
              title: result.title,
              extensionUiHidden: result.extensionUiHidden,
              logo: result.logo,
              activated: result.activated,
            }),
          },
        ],
      };
    } catch (error) {
      return failure(error);
    }
  };

  for (const definition of TOOL_DEFINITIONS) {
    server.registerTool(
      definition.method,
      {
        title: definition.title,
        description: definition.description,
        inputSchema: definition.inputSchema,
        annotations: definition.annotations,
        // Agent-side key for a tool loaded upfront rather than deferred behind tool search
        ...(definition.alwaysLoad ? { _meta: { "anthropic/alwaysLoad": true } } : {}),
      },
      handler(definition),
    );
  }
}
