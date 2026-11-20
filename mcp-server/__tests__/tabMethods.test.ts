import { describe, expect, it } from "vitest";

import { TAB_BRIDGE_METHODS } from "../../entrypoints/core/mcp/protocol";
import { TOOL_DEFINITIONS } from "../toolDefinitions";

describe("TAB_BRIDGE_METHODS", () => {
  it("is exactly the tools that take a tabId", () => {
    const takeTabId = TOOL_DEFINITIONS.filter((tool) => tool.inputSchema && "tabId" in tool.inputSchema).map((tool) => tool.method);
    expect([...TAB_BRIDGE_METHODS].sort()).toEqual(takeTabId.sort());
  });
});
