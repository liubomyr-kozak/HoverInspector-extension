import { describe, expect, it } from "vitest";

import { BridgeMethod } from "../../entrypoints/core/mcp/types";
import { assertGifRunWaits, buildParams, commandName, findTool, formatHelp, formatToolHelp, parseArgv, UsageError } from "../cliArgs";
import { TOOL_DEFINITIONS } from "../toolDefinitions";
import { waitForRun } from "../waitForRun";

const tool = (method: BridgeMethod) => {
  const found = TOOL_DEFINITIONS.find((definition) => definition.method === method);
  if (!found) throw new Error(`no tool ${method}`);
  return found;
};

const noFiles = (path: string): string => {
  throw new Error(`cannot read ${path}`);
};

describe("parseArgv", () => {
  it("reads the command and the flag forms", () => {
    const { command, flags } = parseArgv(["audit-design", "--tab-id", "5", "--grid=8", "--wait", "--no-activate"]);
    expect(command).toBe("audit-design");
    expect(Object.fromEntries(flags)).toEqual({ "tab-id": "5", grid: "8", wait: "true", activate: "false" });
  });

  it("rejects a second positional argument", () => {
    expect(() => parseArgv(["list-tabs", "extra"])).toThrow(UsageError);
  });
});

describe("findTool", () => {
  it("accepts the kebab-case and the MCP name", () => {
    expect(findTool("list-tabs")?.method).toBe(BridgeMethod.LIST_TABS);
    expect(findTool("list_tabs")?.method).toBe(BridgeMethod.LIST_TABS);
    expect(findTool("nope")).toBeUndefined();
  });

  it("gives every MCP tool a command", () => {
    expect(TOOL_DEFINITIONS.map(commandName)).toContain("get-live-watch-patterns");
    expect(TOOL_DEFINITIONS).toHaveLength(Object.values(BridgeMethod).length);
  });
});

describe("buildParams", () => {
  it("passes --gif-dir as gifDir", () => {
    const flags = parseArgv(["x", "--steps", '[{"type":"click","xpath":"//a"}]', "--record-gif", "--gif-dir", "/evidence"]).flags;
    const params = buildParams(tool(BridgeMethod.RUN_STEPS), flags, noFiles);
    expect(params).toMatchObject({ recordGif: true, gifDir: "/evidence" });
  });

  it("reads numbers and booleans by the schema", () => {
    const params = buildParams(tool(BridgeMethod.TAKE_SCREENSHOT), parseArgv(["x", "--tab-id", "7", "--no-activate"]).flags, noFiles);
    expect(params).toEqual({ tabId: 7, activate: false });
  });

  it("keeps a numeric-looking value as text when the parameter is text", () => {
    const params = buildParams(tool(BridgeMethod.GET_SCENARIO), parseArgv(["x", "--id", "123"]).flags, noFiles);
    expect(params).toEqual({ id: "123" });
  });

  it("reads a list of steps from a file", () => {
    const steps = JSON.stringify([{ type: "click", xpath: "//button" }]);
    const params = buildParams(tool(BridgeMethod.RUN_STEPS), parseArgv(["x", "--steps", "@steps.json", "--record-gif"]).flags, () => steps);
    expect(params).toEqual({ steps: [{ type: "click", xpath: "//button" }], recordGif: true });
  });

  it("merges --json with flags, flags winning", () => {
    const params = buildParams(
      tool(BridgeMethod.CAPTURE_CSS_SNAPSHOT),
      parseArgv(["x", "--json", '{"selector":"a","title":"one"}', "--title", "two"]).flags,
      noFiles,
    );
    expect(params).toEqual({ selector: "a", title: "two" });
  });

  it("rejects an unknown flag and names the parameters", () => {
    expect(() => buildParams(tool(BridgeMethod.AUDIT_DESIGN), parseArgv(["x", "--gird", "8"]).flags, noFiles)).toThrow(/--tabId, --grid/);
  });

  it("rejects a value the schema does not accept", () => {
    expect(() => buildParams(tool(BridgeMethod.AUDIT_DESIGN), parseArgv(["x", "--grid", "6"]).flags, noFiles)).toThrow(UsageError);
  });

  it("rejects a missing required parameter", () => {
    expect(() => buildParams(tool(BridgeMethod.GET_SCENARIO), new Map(), noFiles)).toThrow(UsageError);
  });

  it("rejects an unreadable file as a usage error", () => {
    expect(() => buildParams(tool(BridgeMethod.RUN_STEPS), parseArgv(["x", "--steps", "@missing.json"]).flags, noFiles)).toThrow(
      /cannot read missing.json/,
    );
  });

  it("ignores the CLI's own flags", () => {
    expect(buildParams(tool(BridgeMethod.LIST_TABS), parseArgv(["x", "--compact", "--port", "1"]).flags, noFiles)).toEqual({});
  });
});

describe("help", () => {
  it("lists every command and describes a tool's parameters", () => {
    const help = formatHelp();
    for (const definition of TOOL_DEFINITIONS) expect(help).toContain(commandName(definition));
    expect(formatToolHelp(tool(BridgeMethod.RUN_STEPS))).toMatch(/--steps <JSON> \(required\)/);
  });
});

describe("waitForRun", () => {
  const options = (clock: { time: number }) => ({
    timeoutMs: 10_000,
    graceMs: 3000,
    intervalMs: 500,
    now: () => clock.time,
    sleep: async (ms: number) => {
      clock.time += ms;
    },
  });

  it("returns the state once an observed run is over", async () => {
    const clock = { time: 0 };
    const states = [{ executing: false }, { executing: true }, { executing: true }, { executing: false, status: "done" }];
    expect(await waitForRun(async () => states.shift(), options(clock))).toEqual({ executing: false, status: "done" });
  });

  it("with expectGif, waits after the run until the GIF is saved or failed", async () => {
    const clock = { time: 0 };
    const saved = { executing: false, gif: { status: "saved", dir: "/tmp", path: "/tmp/a.gif" } };
    const states = [
      { executing: true },
      { executing: false, gif: { status: "recording", dir: "/tmp" } },
      { executing: false, gif: { status: "encoding", dir: "/tmp" } },
      saved,
    ];
    expect(await waitForRun(async () => states.shift(), { ...options(clock), expectGif: true })).toEqual(saved);
  });

  it("does not trust an idle page before the grace period", async () => {
    const clock = { time: 0 };
    let polls = 0;
    const state = await waitForRun(async () => ({ executing: ++polls < 3 && false }), options(clock));
    expect(state).toEqual({ executing: false });
    expect(clock.time).toBeGreaterThanOrEqual(3000);
  });

  it("gives up after the timeout", async () => {
    const clock = { time: 0 };
    await expect(waitForRun(async () => ({ executing: true }), options(clock))).rejects.toThrow(/did not finish in 10 s/);
  });
});

describe("assertGifRunWaits", () => {
  it("refuses a GIF run that is not waited for", () => {
    expect(() => assertGifRunWaits({ recordGif: true }, false)).toThrow(UsageError);
    expect(() => assertGifRunWaits({ recordGif: true }, true)).not.toThrow();
    expect(() => assertGifRunWaits({}, false)).not.toThrow();
  });
});
