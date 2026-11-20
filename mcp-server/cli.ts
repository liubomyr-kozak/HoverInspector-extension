import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { errorMessage, isValidPort, MCP_BRIDGE_DEFAULT_PORT } from "../entrypoints/core/mcp/protocol";
import { AgentGifStatus, BridgeMethod } from "../entrypoints/core/mcp/types";
import { assertGifRunWaits, buildParams, findTool, formatHelp, formatToolHelp, parseArgv, UsageError } from "./cliArgs";
import { ExtensionBridge } from "./extensionBridge";
import { invokeTool, isScreenshot } from "./invoke";
import { waitForRun } from "./waitForRun";

/**
 * Hover Inspector CLI: every MCP tool as a command, for when an MCP client is not at hand.
 *
 * Like the MCP server it listens on 127.0.0.1 for the browser extension ("MCP bridge" on in the toolbar
 * menu (⋮) > Settings), runs one command, prints the JSON answer to stdout and exits. Diagnostics go to
 * stderr. Exit codes: 0 done, 1 the call failed, 2 the command was typed wrong.
 */
const WAIT_TIMEOUT_SECONDS = 300;
const WAIT_GRACE_MS = 3000;
const WAIT_INTERVAL_MS = 500;

const print = (stream: NodeJS.WriteStream, text: string) => stream.write(`${text}\n`);

async function run(): Promise<number> {
  const { command, flags } = parseArgv(process.argv.slice(2));
  const tool = command && command !== "help" ? findTool(command) : undefined;

  if (!command || command === "help") {
    print(process.stdout, formatHelp());
    return 0;
  }
  if (!tool) throw new UsageError(`Unknown command "${command}". Run without arguments to list the commands.`);
  if (flags.has("help")) {
    print(process.stdout, formatToolHelp(tool));
    return 0;
  }

  const readText = (path: string) => readFileSync(path === "-" ? 0 : path, "utf8");
  const params = buildParams(tool, flags, readText);
  const waits = flags.get("wait") === "true" && (tool.method === BridgeMethod.RUN_SCENARIO || tool.method === BridgeMethod.RUN_STEPS);
  if (flags.get("wait") === "true" && !waits) throw new UsageError("--wait works with run-scenario and run-steps only");
  assertGifRunWaits(params, waits);

  const portFlag = flags.get("port");
  const envPort = Number(process.env.HOVER_INSPECTOR_MCP_PORT);
  const port = portFlag !== undefined ? Number(portFlag) : envPort;
  if (portFlag !== undefined && !isValidPort(port)) throw new UsageError(`--port "${portFlag}" is not a valid port`);

  const waitSeconds = flags.has("timeout") ? Number(flags.get("timeout")) : WAIT_TIMEOUT_SECONDS;
  if (!(waitSeconds > 0)) throw new UsageError(`--timeout "${flags.get("timeout")}" must be a number of seconds`);

  const bridge = new ExtensionBridge({
    port: isValidPort(port) ? port : MCP_BRIDGE_DEFAULT_PORT,
    extensionId: process.env.HOVER_INSPECTOR_EXTENSION_ID || undefined,
  });
  await bridge.start();
  try {
    if (!bridge.error) {
      print(process.stderr, `[hover-inspector] waiting for the extension on 127.0.0.1:${bridge.port} (up to 35 s)`);
    }
    const result = await invokeTool(bridge, tool.method, params);
    const space = flags.has("compact") && flags.get("compact") !== "false" ? undefined : 2;

    if (tool.method === BridgeMethod.TAKE_SCREENSHOT) {
      if (!isScreenshot(result)) throw new Error("The extension returned no image");
      const file = resolve(flags.get("out") ?? `hover-inspector-${new Date().toISOString().replace(/[:.]/g, "-")}.png`);
      writeFileSync(file, Buffer.from(result.data, "base64"));
      print(process.stdout, JSON.stringify(
          {
            file,
            tabId: result.tabId,
            url: result.url,
            title: result.title,
            extensionUiHidden: result.extensionUiHidden,
            logo: result.logo,
            activated: result.activated,
          },
          null,
          space,
        ));
      return 0;
    }

    if (!waits) {
      print(process.stdout, JSON.stringify(result, null, space));
      return 0;
    }

    const finalState = await waitForRun(() => invokeTool(bridge, BridgeMethod.GET_SCENARIO_RUN, { tabId: params.tabId }), {
      timeoutMs: waitSeconds * 1000,
      graceMs: WAIT_GRACE_MS,
      intervalMs: WAIT_INTERVAL_MS,
      now: Date.now,
      sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
      expectGif: params.recordGif === true,
    });
    print(process.stdout, JSON.stringify({ started: result, run: finalState }, null, space));
    const { error, gif } = finalState as { error?: unknown; gif?: { status?: unknown } };
    return error || gif?.status === AgentGifStatus.FAILED ? 1 : 0;
  } finally {
    await bridge.close();
  }
}

run()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    print(process.stderr, `Error: ${errorMessage(error)}`);
    process.exit(error instanceof UsageError ? 2 : 1);
  });
