import { browser } from "wxt/browser";

import { errorMessage } from "@entrypoints/core/mcp/protocol";
import type { BridgeParams } from "@entrypoints/core/mcp/types";
import {
  PAGE_CAPTURE_DEFAULT_BODY_CHARS,
  PAGE_CAPTURE_DEFAULT_LIMIT,
  PAGE_CAPTURE_KEY,
  PAGE_CAPTURE_MAX_BODY,
  PAGE_CAPTURE_MAX_DETAILS,
  PAGE_CAPTURE_MAX_ENTRIES,
} from "@entrypoints/core/pageCapture/constants";
import {
  parseCaptureReport,
  parseConsoleEntry,
  parseNetworkDetail,
  parseNetworkEntry,
} from "@entrypoints/core/pageCapture/guards";
import { CaptureCommand, CaptureKind, type NetworkReadOptions } from "@entrypoints/core/pageCapture/types";

import { skipTab } from "../shared/utils";
import { holdPageCapture, injectPageCapture } from "../pageCapture";
import { optionalBoolean, optionalNumber, optionalString } from "./params";
import { resolveTab } from "./tabTools";

const STARTED_NOW =
  "Capture has just started in this tab, so nothing from before this call was recorded. Reload the page or " +
  "repeat the action, then call again with since = lastSeq.";

/**
 * Runs in the page, so it must stand alone: no imports, no outer variables. Whatever it returns is untrusted
 * (a page can fake it) and is checked by the caller.
 */
function readPageCapture(keyName: string, command: string, ...args: unknown[]): unknown {
  const control = (window as unknown as Record<symbol, unknown>)[Symbol.for(keyName)];
  return typeof control === "function" ? control(command, ...args) : null;
}

/** Runs the page's capture function in the tab's top frame and returns its untrusted answer */
async function callPageCapture(tabId: number, args: unknown[]): Promise<unknown> {
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      world: "MAIN",
      func: readPageCapture,
      args: [PAGE_CAPTURE_KEY, ...args] as [string, string, ...unknown[]],
    });
    return injection?.result;
  } catch (error) {
    throw new Error(`Cannot read this tab: ${errorMessage(error)}`);
  }
}

/** get_network_requests' filters and body options */
function networkOptions(params: BridgeParams): NetworkReadOptions {
  return {
    urlContains: optionalString(params, "urlContains"),
    method: optionalString(params, "method"),
    includeBodies: optionalBoolean(params, "includeBodies") === true,
    maxBodyChars: readCount(params, "maxBodyChars", PAGE_CAPTURE_DEFAULT_BODY_CHARS, 100, PAGE_CAPTURE_MAX_BODY),
  };
}

function readCount(params: BridgeParams, key: string, fallback: number, min: number, max: number): number {
  const value = optionalNumber(params, key) ?? fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`"${key}" must be a whole number from ${min} to ${max}`);
  }
  return value;
}

async function readCapture(params: BridgeParams, kind: CaptureKind) {
  const tab = await resolveTab(params);
  if (skipTab(tab, { allowLoading: true })) {
    throw new Error("Hover Inspector cannot read this tab (browser pages, the new tab page and the web store are off limits)");
  }
  const tabId = tab.id as number;
  const since = readCount(params, "since", 0, 0, Number.MAX_SAFE_INTEGER);
  const limit = readCount(params, "limit", PAGE_CAPTURE_DEFAULT_LIMIT, 1, PAGE_CAPTURE_MAX_ENTRIES);
  const onlyProblems = optionalBoolean(params, "onlyProblems") === true;

  // The agent works in this tab: capture is allowed here, for as long as it keeps asking
  await holdPageCapture(tabId, tab.url);

  const options = kind === CaptureKind.NETWORK ? networkOptions(params) : null;
  const read = () => callPageCapture(tabId, [CaptureCommand.READ, kind, since, limit, onlyProblems, options]);
  const parse = (raw: unknown) =>
    kind === CaptureKind.CONSOLE ? parseCaptureReport(raw, parseConsoleEntry) : parseCaptureReport(raw, parseNetworkEntry);

  const report = parse(await read());
  if (report) return { tabId, url: tab.url || "", capturing: true, startedNow: false, ...report };

  // No recorder in the page yet: start it now. Pages loaded from here on are recorded from their first script.
  try {
    await injectPageCapture(tabId);
  } catch (error) {
    throw new Error(`Cannot start capture in this tab: ${errorMessage(error)}`);
  }
  return { tabId, url: tab.url || "", capturing: true, startedNow: true, entries: [], lastSeq: 0, missed: 0, note: STARTED_NOW };
}

export const getConsoleLogs = (params: BridgeParams) => readCapture(params, CaptureKind.CONSOLE);
export const getNetworkRequests = (params: BridgeParams) => readCapture(params, CaptureKind.NETWORK);

/** get_network_request: one request with its headers and full bodies */
export async function getNetworkRequest(params: BridgeParams) {
  const tab = await resolveTab(params);
  if (skipTab(tab, { allowLoading: true })) throw new Error("Hover Inspector cannot read this tab");
  const tabId = tab.id as number;
  const seq = readCount(params, "seq", 0, 1, Number.MAX_SAFE_INTEGER);
  await holdPageCapture(tabId, tab.url);
  const answer = parseNetworkDetail(await callPageCapture(tabId, [CaptureCommand.DETAIL, seq]));
  if (!answer) throw new Error("Nothing is recorded in this tab yet: call get_network_requests first");
  if (!answer.found) throw new Error(`Request ${seq} is no longer kept (the page keeps the last ${PAGE_CAPTURE_MAX_ENTRIES}; seq restarts on reload)`);
  return {
    tabId,
    ...answer.entry,
    ...(answer.hasDetail ? {} : { note: `Headers and bodies are kept for the newest ${PAGE_CAPTURE_MAX_DETAILS} requests only` }),
  };
}
