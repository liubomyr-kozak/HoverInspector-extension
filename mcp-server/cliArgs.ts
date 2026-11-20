import { z, type ZodTypeAny } from "zod";

import type { BridgeParams } from "../entrypoints/core/mcp/types";
import { TOOL_DEFINITIONS, type ToolDefinition } from "./toolDefinitions";

/** A mistake in how the command was typed: the CLI prints it with the usage and exits with code 2 */
export class UsageError extends Error {}

/** Flags of the CLI itself; every other flag is a parameter of the tool */
export const CLI_FLAGS = ["help", "port", "json", "out", "wait", "timeout", "compact"] as const;

export interface ParsedArgv {
  /** First argument that is not a flag: the tool name */
  command: string | null;
  flags: Map<string, string>;
}

const normalize = (name: string) => name.replace(/[-_]/g, "").toLowerCase();

/** list_tabs → list-tabs */
export const commandName = (definition: ToolDefinition) => definition.method.replace(/_/g, "-");

export function findTool(name: string): ToolDefinition | undefined {
  return TOOL_DEFINITIONS.find((definition) => normalize(definition.method) === normalize(name));
}

/**
 * `--key value`, `--key=value`, `--key` (true) and `--no-key` (false). A value that starts with `--` is the
 * next flag, not a value.
 */
export function parseArgv(argv: readonly string[]): ParsedArgv {
  const flags = new Map<string, string>();
  let command: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h") {
      flags.set("help", "true");
      continue;
    }
    if (!arg.startsWith("--")) {
      if (command === null) command = arg;
      else throw new UsageError(`Unexpected argument "${arg}". Flags start with --`);
      continue;
    }
    const equals = arg.indexOf("=");
    if (equals !== -1) {
      flags.set(arg.slice(2, equals), arg.slice(equals + 1));
      continue;
    }
    const name = arg.slice(2);
    const next = argv[i + 1];
    if (name.startsWith("no-")) {
      flags.set(name.slice(3), "false");
    } else if (next !== undefined && !next.startsWith("--")) {
      flags.set(name, next);
      i++;
    } else {
      flags.set(name, "true");
    }
  }
  return { command, flags };
}

const unwrap = (schema: ZodTypeAny): ZodTypeAny => {
  let current = schema;
  while (current instanceof z.ZodOptional) current = current.unwrap();
  return current;
};

function describeType(schema: ZodTypeAny): string {
  const inner = unwrap(schema);
  if (inner instanceof z.ZodString) return "text";
  if (inner instanceof z.ZodNumber) return "number";
  if (inner instanceof z.ZodBoolean) return "true|false";
  if (inner instanceof z.ZodUnion) return inner.options.map((option: ZodTypeAny) => describeType(option)).join("|");
  if (inner instanceof z.ZodLiteral) return String(inner.value);
  return "JSON";
}

const formatIssues = (error: z.ZodError) =>
  error.issues.map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message)).join("; ");

/**
 * Turns the flags into tool parameters. A flag value is tried as JSON first (`5`, `true`, `["a"]`, `{...}`),
 * then as plain text, and the first reading the tool's schema accepts wins, so `--id 123` stays text for a
 * text parameter and `--tab-id 123` becomes a number. `@file` reads the value from a file (`--steps @steps.json`).
 */
export function buildParams(
  definition: ToolDefinition,
  flags: ReadonlyMap<string, string>,
  readText: (path: string) => string,
): BridgeParams {
  const shape = definition.inputSchema ?? {};
  const byName = new Map(Object.keys(shape).map((key) => [normalize(key), key]));

  const jsonFlag = flags.get("json");
  let base: Record<string, unknown> = {};
  if (jsonFlag !== undefined) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonFlag.startsWith("@") ? readText(jsonFlag.slice(1)) : jsonFlag);
    } catch (error) {
      throw new UsageError(`--json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new UsageError("--json must be a JSON object");
    }
    base = parsed as Record<string, unknown>;
  }

  const params: Record<string, unknown> = { ...base };
  for (const [flag, raw] of flags) {
    if ((CLI_FLAGS as readonly string[]).includes(flag)) continue;
    const key = byName.get(normalize(flag));
    if (!key) {
      const known = Object.keys(shape).map((name) => `--${name}`).join(", ") || "none";
      throw new UsageError(`${commandName(definition)} has no --${flag}. Parameters: ${known}`);
    }
    let text = raw;
    if (raw.startsWith("@")) {
      try {
        text = readText(raw.slice(1));
      } catch (error) {
        throw new UsageError(`--${flag}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const candidates: unknown[] = [];
    try {
      candidates.push(JSON.parse(text));
    } catch {
      // not JSON: the text itself is the only reading
    }
    candidates.push(text);
    const accepted = candidates.find((candidate) => shape[key].safeParse(candidate).success);
    if (accepted === undefined) {
      const check = shape[key].safeParse(candidates[0]);
      throw new UsageError(`--${flag}: ${check.success ? "invalid value" : formatIssues(check.error)}`);
    }
    params[key] = accepted;
  }

  const result = z.object(shape).strict().safeParse(params);
  if (!result.success) throw new UsageError(formatIssues(result.error));
  return result.data;
}

export function formatHelp(): string {
  const width = Math.max(...TOOL_DEFINITIONS.map((definition) => commandName(definition).length));
  const rows = TOOL_DEFINITIONS.map((definition) => `  ${commandName(definition).padEnd(width)}  ${definition.title}`);
  return [
    "Hover Inspector CLI: the same tools as the MCP server, from a terminal.",
    "",
    "Usage: hover-inspector-cli <command> [--parameter value ...] [options]",
    "       hover-inspector-cli <command> --help",
    "",
    "Commands:",
    ...rows,
    "",
    "Options:",
    "  --json <object|@file>  Parameters as one JSON object (flags override it)",
    "  --out <file>           take-screenshot: where to save the PNG (default: ./hover-inspector-<time>.png)",
    "  --wait                 run-scenario, run-steps: wait until the run is over and print its final state",
    "  --timeout <seconds>    With --wait: give up after this long (default 300)",
    "  --port <port>          Port the extension connects to (default: HOVER_INSPECTOR_MCP_PORT or 17345)",
    "  --compact              Print JSON on one line",
    "",
    "A parameter value may be JSON (--steps '[{\"type\":\"click\",\"xpath\":\"//a\"}]') or @file (--steps @steps.json).",
    "The extension connects to this CLI like to the MCP server: turn on \"MCP bridge\" in its Settings, and",
    "close the MCP server first, because only one process can hold the port.",
  ].join("\n");
}

export function formatToolHelp(definition: ToolDefinition): string {
  const shape = definition.inputSchema ?? {};
  const lines = Object.entries(shape).map(([key, schema]) => {
    const description = schema.description ?? unwrap(schema).description;
    const required = schema.isOptional() ? "" : " (required)";
    return `  --${key} <${describeType(schema)}>${required}${description ? `  ${description}` : ""}`;
  });
  return [
    `${commandName(definition)}: ${definition.title}`,
    "",
    definition.description,
    "",
    lines.length ? ["Parameters:", ...lines].join("\n") : "No parameters.",
  ].join("\n");
}

/**
 * The page hands a recorded GIF over once, to the process that started the run: a later `get-scenario-run` in a new
 * process could not write it, so a GIF run must be waited for in the same command.
 */
export function assertGifRunWaits(params: BridgeParams, waits: boolean) {
  if (params.recordGif === true && !waits) {
    throw new UsageError("--record-gif needs --wait: the GIF is written by the command that waits for the run");
  }
}
