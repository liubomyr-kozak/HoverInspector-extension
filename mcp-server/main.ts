import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { isValidPort, MCP_BRIDGE_DEFAULT_PORT } from "../entrypoints/core/mcp/protocol";
import { ExtensionBridge } from "./extensionBridge";
import { registerTools } from "./tools";

/**
 * Hover Inspector MCP server. The agent's MCP client starts it (stdio); it listens on 127.0.0.1 for the
 * browser extension, which connects while "MCP bridge" is on in the toolbar menu (⋮) > Settings.
 *
 * Environment: HOVER_INSPECTOR_MCP_PORT (default 17345, must match the extension), and optionally
 * HOVER_INSPECTOR_EXTENSION_ID to accept only that extension build.
 */
const envPort = Number(process.env.HOVER_INSPECTOR_MCP_PORT);
const port = isValidPort(envPort) ? envPort : MCP_BRIDGE_DEFAULT_PORT;

const bridge = new ExtensionBridge({ port, extensionId: process.env.HOVER_INSPECTOR_EXTENSION_ID || undefined });
await bridge.start();
// stdout belongs to the MCP protocol; diagnostics go to stderr
process.stderr.write(
  bridge.error ? `[hover-inspector-mcp] ${bridge.error}\n` : `[hover-inspector-mcp] waiting for the extension on 127.0.0.1:${port}\n`,
);

/**
 * The skill's absolute path: agents in other projects cannot resolve a path relative to this repository. The
 * built server lives in <repo>/dist/mcp-server/, the skill in <repo>/mcp-server/hover-inspector-cli/.
 */
const skillPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../mcp-server/hover-inspector-cli/SKILL.md");
const skillLocation = existsSync(skillPath) ? skillPath : "mcp-server/hover-inspector-cli/SKILL.md in the Hover Inspector repository";

const server = new McpServer(
  { name: "hover-inspector", version: "1.1.0" },
  {
    instructions: [
      // Front-loaded: clients cut long instructions, and some match tool searches only against the beginning
      "Use these tools for any browser evidence or check in the user's real browser: screenshots, a GIF or video " +
        "of a flow, reproducing a bug, verifying a UI change, page styles, console and network. Use them instead " +
        "of the hover-inspector CLI or other browser tools; the CLI is only for when the user asks for it.",
      "Evidence for anything the user does on a page (click, open, type, change state) is a GIF of the whole " +
        "flow; a PNG alone is only for a static state.",
      "Order: 1) list_tabs, pick the tab (never guess tabId); 2) find elements as text: capture_css_snapshot + " +
        "get_css_snapshot (maxDepth) give XPaths; 3) dry run: the whole flow in one run_steps without recordGif, " +
        "with waitElementVisible after each action and getText for text to check; read get_scenario_run (status, " +
        "error, texts) and fix failing steps; 4) only after a passing dry run, the same steps once with recordGif " +
        "(poll get_scenario_run until gif.status is saved); 5) open the GIF once, then report. Check with text " +
        "answers, not screenshots: take_screenshot only when the text cannot explain a failure.",
      "Work in the app as the user already runs it (same tab, server and environment); if it is unclear what to " +
        "launch, ask the user. Ask before submitting, saving, deleting or typing the user's data.",
      `Full workflow and reference: the hover-inspector-cli skill, ${skillLocation}.`,
      "Tools that read a page open the Hover Inspector panel in that tab; screenshots and GIFs leave it out.",
    ].join(" "),
  },
);
registerTools(server, bridge);
await server.connect(new StdioServerTransport());

const shutdown = () => {
  bridge.close().finally(() => process.exit(0));
};
process.stdin.on("close", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
