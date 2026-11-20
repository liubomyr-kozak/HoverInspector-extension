import { z, type ZodRawShape } from "zod";

import { AnnotationMode, AnnotationTone, BridgeMethod } from "../entrypoints/core/mcp/types";
import { GifCueStyle } from "../entrypoints/shared/gifRecording/types";
import { StepType } from "../entrypoints/content/modules/PopupContainer/AutomationScenarios/types";

/** The hints an MCP client shows before it lets an agent call a tool */
export interface ToolHints {
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  openWorldHint: boolean;
}

/**
 * One Hover Inspector capability, independent of how it is reached: the MCP server registers each as
 * a tool and the CLI turns each into a command, so both take the same input and give the same answer.
 */
export interface ToolDefinition {
  method: BridgeMethod;
  title: string;
  /** What the agent (or `--help`) reads to decide when to use it, so it says what comes back */
  description: string;
  inputSchema?: ZodRawShape;
  annotations: ToolHints;
  /**
   * Shown to the agent from the start of the session instead of only after a tool search (some agents defer MCP
   * tools by default). Only for the few tools every evidence task needs; other clients ignore the flag.
   */
  alwaysLoad?: boolean;
}

const tabId = z
  .number()
  .int()
  .nonnegative()
  .optional()
  .describe("Browser tab id from list_tabs. Default: the active tab of the last focused window.");

const step = z.object({
  type: z.nativeEnum(StepType).refine((type) => type !== StepType.NOT_SET, "Pick a step type"),
  xpath: z.string().optional().describe("XPath of the target element (every step type that acts on an element)"),
  alternativeXpaths: z.array(z.string()).optional().describe("Fallback XPaths tried when xpath matches nothing"),
  value: z
    .string()
    .optional()
    .describe(
      "input/select: the text or option; keyPress: a combo such as 'Enter' or 'Control+a'; navigate/redirect: the URL; " +
        "wait: milliseconds; code: JavaScript; notification/confirmation: the message",
    ),
  delay: z.number().nonnegative().optional().describe("notification: auto-close time in ms"),
  enableNavigation: z
    .boolean()
    .optional()
    .describe("navigate: false keeps the step but skips it on playback. Default: the page is opened"),
});

const recordGif = z
  .boolean()
  .optional()
  .describe(
    "Record the run as a GIF with the cursor and clicks. Map the route first: find and try every step of these " +
      "steps without recording, then record the checked flow in this one call; if a step fails, fix it and record " +
      "the whole flow again. This MCP server writes the file into gifDir; no browser " +
      "download or prompt is involved. The tab is brought to the front, unless the user turned on \"Record GIFs in " +
      "background tabs\": then it is filmed where it is.",
  );

const gifDir = z
  .string()
  .optional()
  .describe(
    "With recordGif: absolute path of the folder for the GIF, e.g. the task's evidence folder in the project you " +
      "work on. Created if missing. Default: the user's Downloads folder. get_scenario_run gives the file as gif.path.",
  );

const gifStyle = z
  .nativeEnum(GifCueStyle)
  .optional()
  .describe(
    "How the GIF shows actions: pointer (default) draws a cursor that travels to each action and a click ring with a " +
      "'Clicked' label; video looks like a screen recording: no cursor, only a short ripple where a click lands.",
  );

const point = z.object({ x: z.number(), y: z.number() });

const annotationItem = z.object({
  selector: z.string().optional().describe("CSS selector of the element to box"),
  xpath: z.string().optional().describe("XPath of the element to box (instead of selector)"),
  all: z.boolean().optional().describe("Box every match, not only the first one; the label goes on the first"),
  showSize: z.boolean().optional().describe("Add the element's size in CSS pixels to the label, e.g. '320 × 48'"),
  arrow: z.boolean().optional().describe("Point an arrow at the element; the label moves to the arrow's tail"),
  arrowFrom: point.optional().describe("Where the element's arrow starts (implies arrow). Default: beside the element"),
  box: z.boolean().optional().describe("false: no box, only the arrow points at the element. Default true"),
  from: point.optional().describe("Without selector/xpath: an arrow from this viewport point to `to`"),
  to: point.optional().describe("The arrowhead's viewport point (with from)"),
  x: z.number().optional().describe("Without selector/xpath: viewport x in CSS pixels where the label goes"),
  y: z.number().optional().describe("Without selector/xpath: viewport y in CSS pixels where the label goes"),
  label: z.string().max(200).optional().describe("Text shown next to the box, e.g. 'Wrong spacing: 12px, expected 16px'"),
  tone: z
    .nativeEnum(AnnotationTone)
    .optional()
    .describe("Colour: highlight (blue, default), error (red), warning (amber) or success (green)"),
});

const readOnly: ToolHints = { readOnlyHint: true, openWorldHint: false };

export const TOOL_DEFINITIONS: readonly ToolDefinition[] = [
  {
    method: BridgeMethod.STATUS,
    title: "Connection status",
    description: "Checks that the Hover Inspector browser extension is connected and returns its version and methods.",
    annotations: readOnly,
  },
  {
    method: BridgeMethod.LIST_TABS,
    alwaysLoad: true,
    title: "List tabs",
    description: "Lists the open browser tabs Hover Inspector can work in (id, title, URL, active, inspector on).",
    annotations: readOnly,
  },
  {
    method: BridgeMethod.TAKE_SCREENSHOT,
    alwaysLoad: true,
    title: "Screenshot",
    description:
      "Captures the visible part of a tab as a PNG image, like a frame of a recorded GIF: Hover Inspector's own UI " +
      "(panel, launcher, replay pointer, page highlights) is hidden for the capture, the boxes and labels of annotate " +
      "stay, and the Hover Inspector logo is drawn in the bottom-right corner unless the user turned on \"Hide logo " +
      "on GIFs and screenshots\". A background tab is captured where it is when the user turned on \"Record GIFs " +
      "in background tabs\"; otherwise it is brought to the front first unless activate is false. activate: true " +
      "always brings it to the front. The answer's activated says whether the tab was switched to.",
    inputSchema: {
      tabId,
      activate: z.boolean().optional(),
      hideExtensionUi: z
        .boolean()
        .optional()
        .describe("Default true. false captures the page with Hover Inspector's panel and launcher as the user sees them."),
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    method: BridgeMethod.ANNOTATE,
    title: "Annotate page",
    description:
      "Draws on the page so a following take_screenshot or recorded GIF shows what you mean: boxes around elements " +
      "with labels, the element's size (showSize), arrows pointing at elements (arrow) or between two points (from, " +
      "to), and labels at a viewport point. They follow their elements on scroll. Returns each " +
      "annotation's id, matched element and viewport rect, plus the items that matched nothing in problems. Fails only " +
      "when nothing could be drawn. The annotations stay until clear_annotations or until Hover Inspector is switched " +
      "off in the tab. Opens the Hover Inspector panel in the tab; screenshots hide it.",
    inputSchema: {
      tabId,
      items: z
        .array(annotationItem)
        .min(1)
        .max(50)
        .describe("What to draw. Each item needs selector or xpath (an element), from and to (an arrow), or x, y and label."),
      mode: z
        .nativeEnum(AnnotationMode)
        .optional()
        .describe("replace (default) removes the annotations already on the page first; append adds to them"),
      scrollIntoView: z.boolean().optional().describe("Scroll the first annotated element to the middle of the viewport"),
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    method: BridgeMethod.START_GIF_RECORDING,
    alwaysLoad: true,
    title: "Start a GIF recording",
    description:
      "Starts recording the tab as a GIF, like a video: a frame about every 0.6 s, whatever happens until " +
      "stop_gif_recording, including the time between your calls. Map the route before starting: find and try " +
      "every step without recording, so the recording only replays checked steps. For a flow of steps alone, " +
      "prefer one run_steps call with recordGif. Use this when the GIF must also show annotate (boxes and labels " +
      "appear when added) or several separate calls: run_steps / run_scenario (their cursor and clicks are drawn), " +
      "wait, page loads. Hover " +
      "Inspector's own panel and launcher are not filmed. The tab is brought to the front and must stay there, unless " +
      "the user turned on \"Record GIFs in background tabs\": then it is filmed where it is. " +
      "Opens the Hover Inspector panel in the tab.",
    inputSchema: {
      tabId,
      gifDir: gifDir.describe(
        "Absolute path of the folder for the GIF, e.g. the task's evidence folder. Created if missing. Default: Downloads.",
      ),
      gifStyle,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    method: BridgeMethod.STOP_GIF_RECORDING,
    alwaysLoad: true,
    title: "Stop the GIF recording",
    description:
      "Ends the recording started by start_gif_recording and writes the GIF: into gifDir when given, else into the " +
      "folder given at the start, else the Downloads folder. Returns gif.path (checked on disk) or gif.error, and " +
      "the frame count. The GIF plays in real time; a long recording keeps fewer frames per second.",
    inputSchema: {
      tabId,
      gifDir: gifDir.describe("Folder for the GIF. Default: the one given to start_gif_recording, else Downloads."),
      title: z.string().optional().describe("Name for the file, e.g. 'checkout flow'. Default: agent recording"),
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    method: BridgeMethod.CLEAR_ANNOTATIONS,
    title: "Clear annotations",
    description: "Removes the boxes and labels drawn by annotate: the given ids, or all of them.",
    inputSchema: { tabId, ids: z.array(z.string()).optional().describe("Annotation ids from annotate. Default: all.") },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    method: BridgeMethod.GET_PAGE_INFO,
    title: "Page info",
    description:
      "Viewport facts of a page (sizes, device pixel ratio, zoom, root font size, scrollbar) and the Page Ruler checks " +
      "(viewport meta, horizontal overflow, small tap targets, small input fonts). Opens the Hover Inspector panel in the tab.",
    inputSchema: { tabId },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.AUDIT_DESIGN,
    title: "Design audit and palette",
    description:
      "Scans a page like the Color Palette & Typography tool: text, background and border colours with usage counts, " +
      "type styles, font families and sizes, spacing, radii, shadows, CSS variables, design issues with a score, and " +
      "the palette as a theme (colors, typography, spacing, radii, shadows) plus a :root CSS variables sheet. Use it " +
      "instead of guessing a site's palette. Opens the Hover Inspector panel in the tab.",
    inputSchema: { tabId, grid: z.union([z.literal(4), z.literal(8)]).optional().describe("Spacing grid in px") },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.GET_DESIGN_THEME,
    title: "Saved design theme",
    description:
      "The design theme the user imported into Hover Inspector (colors, typography, spacing, radii, shadows, borders " +
      "as token maps), the spacing grid, and the colour picker history. theme is null when none was imported.",
    annotations: readOnly,
  },
  {
    method: BridgeMethod.LIST_CSS_SNAPSHOTS,
    title: "List CSS snapshots",
    description: "Lists the saved CSS snapshots (id, title, URL, time, element count, viewport).",
    annotations: readOnly,
  },
  {
    method: BridgeMethod.GET_CSS_SNAPSHOT,
    title: "Get a CSS snapshot",
    description:
      "One saved CSS snapshot: a tree of elements with tag, id, classes, XPath variants, bounds and the computed " +
      "styles that differ from browser defaults. Full-page snapshots are large: pass maxDepth to cut the tree.",
    inputSchema: { id: z.string(), maxDepth: z.number().int().nonnegative().optional() },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.CAPTURE_CSS_SNAPSHOT,
    title: "Capture a CSS snapshot",
    description:
      "Captures the computed styles of the whole page, or of one element (selector or xpath), and saves it to the " +
      "CSS Snapshot list. Returns its id for compare_css_snapshots. Opens the Hover Inspector panel in the tab.",
    inputSchema: {
      tabId,
      selector: z.string().optional().describe("CSS selector of one element"),
      xpath: z.string().optional().describe("XPath of one element"),
      title: z.string().optional(),
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    method: BridgeMethod.COMPARE_CSS_SNAPSHOTS,
    title: "Compare CSS snapshots",
    description:
      "Diffs two saved snapshots (before, after) like the Snapshot Compare view: added, removed and modified " +
      "elements with style, attribute and position changes, and a summary. Use it for visual regression checks.",
    inputSchema: {
      beforeId: z.string(),
      afterId: z.string(),
      limit: z.number().int().positive().optional().describe("Most elements listed per group, default 100"),
      positionThreshold: z.number().nonnegative().optional().describe("Ignore moves smaller than this, px"),
      comparePositions: z.boolean().optional(),
      compareAttributes: z.boolean().optional(),
      ignoreProperties: z.array(z.string()).optional(),
    },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.LIST_SCENARIOS,
    title: "List automation scenarios",
    description: "Lists the saved Automation Scenarios (id, title, description, step count and types, tags).",
    annotations: readOnly,
  },
  {
    method: BridgeMethod.GET_SCENARIO,
    title: "Get a scenario",
    description: "One saved scenario with all its steps (type, xpath, value...).",
    inputSchema: { id: z.string() },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.SAVE_SCENARIO,
    title: "Save a scenario",
    description:
      "Creates a scenario (leave id out) or updates one (id from list_scenarios; fields left out keep their value). " +
      "It appears in the user's Automation Scenarios list and can be run with run_scenario. Reuse XPaths from " +
      "get_live_watch_patterns, get_scenario or snapshots rather than inventing them.",
    inputSchema: {
      id: z.string().optional(),
      title: z.string().optional(),
      description: z.string().optional(),
      steps: z.array(step).optional(),
      tags: z.array(z.string()).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    method: BridgeMethod.RUN_SCENARIO,
    title: "Run a scenario",
    description:
      "Plays a saved scenario in a tab, like the panel's play button: it clicks, types and navigates on that page. " +
      "Returns right away; poll get_scenario_run for progress. With recordGif, keep polling after the run until " +
      "gif.status is saved (gif.path is the written file) or failed (gif.error).",
    inputSchema: {
      scenarioId: z.string(),
      tabId,
      startFromStep: z.number().int().nonnegative().optional(),
      recordGif,
      gifStyle,
      gifDir,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  },
  {
    method: BridgeMethod.RUN_STEPS,
    alwaysLoad: true,
    title: "Click, type and record on a page",
    description:
      "Runs steps at once on a tab's page without saving a scenario: click, input, select, keyPress, hover, wait, " +
      "waitElementVisible and the other step types, with elements addressed by XPath. The page shows a cursor for " +
      "each action. A step that opens another page ends the run (for multi-page flows use save_scenario and " +
      "run_scenario). Returns right away; poll get_scenario_run until executing is false. With recordGif, keep " +
      "polling until gif.status is saved (gif.path is the written file) or failed (gif.error).",
    inputSchema: {
      steps: z.array(step).min(1).max(500),
      tabId,
      recordGif,
      gifStyle,
      gifDir,
      title: z.string().max(80).optional().describe("Goes into the GIF file name. Default: AI agent"),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  },
  {
    method: BridgeMethod.GET_SCENARIO_RUN,
    alwaysLoad: true,
    title: "Scenario run progress",
    description:
      "Whether a scenario or run_steps is playing in the tab, its status, current step, progress and error; texts: " +
      "what getText steps read on this page ({ key: text }; passwords and credential-like keys are [redacted], long " +
      "texts cut), so a check needs no screenshot; and " +
      "gif for a run started with recordGif: status recording, encoding (built after the run), saved (path: the " +
      "file, checked on disk; note: why it is incomplete) or failed (error). null: none in this page yet (after a " +
      "step opened another page, it appears there a moment later).",
    inputSchema: { tabId },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.GET_LIVE_WATCH_PATTERNS,
    title: "Repeated action patterns",
    description:
      "Action sequences the user repeated, found by Automation live watching (it must be on in the extension), " +
      "each with its site, ready scenario steps and whether it is already saved. A starting point for save_scenario. " +
      "Typed text is not shared, so input steps have no value. origin (e.g. https://example.com) limits it to one site.",
    inputSchema: { limit: z.number().int().min(1).max(20).optional(), origin: z.string().optional() },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.GET_CONSOLE_LOGS,
    title: "Page console logs",
    description:
      "What the page wrote to its console: console.log/info/warn/error/debug calls, uncaught exceptions with their stack, " +
      "unhandled promise rejections and images, scripts or styles that failed to load (the last 500). Each entry has a seq; " +
      "pass lastSeq back as since to get only what is new (numbering restarts when the page reloads). missed counts entries " +
      "lost to the buffer or the limit. onlyProblems keeps warnings, errors and exceptions. Recording exists only in tabs " +
      "you ask about, and stops 5 minutes after your last call (the page is put back as it was). The first call in a tab " +
      "starts it and answers startedNow: true with nothing recorded yet: reload the page (or repeat the action), then call " +
      "again. Pages loaded after that are recorded from their first script. Limits: http(s) pages, top frame, Chromium only; " +
      "messages from the browser itself (CSP, CORS, deprecations) are not included. Does not open the inspector panel.",
    inputSchema: {
      tabId,
      since: z.number().int().min(0).optional().describe("Only entries with a seq above this (default 0: all kept)"),
      limit: z.number().int().min(1).max(500).optional().describe("The newest this many entries (default 200)"),
      onlyProblems: z.boolean().optional().describe("Only warnings, errors, exceptions, rejections and failed loads"),
    },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.GET_NETWORK_REQUESTS,
    title: "Page network requests",
    description:
      "The fetch() and XMLHttpRequest calls the page made (the last 500): method, absolute URL (it may contain query " +
      "tokens), HTTP status (null when there was no response), duration in ms (until the response headers) and the error " +
      "kind. includeBodies adds request and response headers and bodies (text and JSON; binary, opaque and streamed " +
      "bodies are described, not shown), each cut to maxBodyChars; they are kept for the newest 100 requests. Values " +
      "that look like secrets (Authorization, cookies, tokens, passwords) are masked as [redacted]. A body still being " +
      "read has state pending: ask again. For one request in full use get_network_request with its seq. urlContains " +
      "and method narrow the list. Each entry has a seq; pass lastSeq back as since to get only what is new " +
      "(numbering restarts when the page reloads). missed counts entries lost to the buffer or the limit. onlyProblems keeps " +
      "failed requests (status 400+ or no response). Not included: images, scripts, styles, WebSocket, sendBeacon and form " +
      "navigations. Same recording rules and limits as get_console_logs: the first call in a tab starts it " +
      "(startedNow: true, nothing recorded yet), so reload the page and call again. Does not open the inspector panel.",
    inputSchema: {
      tabId,
      since: z.number().int().min(0).optional().describe("Only entries with a seq above this (default 0: all kept)"),
      limit: z.number().int().min(1).max(500).optional().describe("The newest this many entries (default 200)"),
      onlyProblems: z.boolean().optional().describe("Only failed requests"),
      urlContains: z.string().optional().describe("Only URLs containing this text (case-insensitive), e.g. '/search/v1/audits'"),
      method: z.string().optional().describe("Only this HTTP method, e.g. POST"),
      includeBodies: z.boolean().optional().describe("Add headers, request body and response body to every entry"),
      maxBodyChars: z
        .number()
        .int()
        .min(100)
        .max(32000)
        .optional()
        .describe("With includeBodies: each body cut to this many characters (default 4000)"),
    },
    annotations: readOnly,
  },
  {
    method: BridgeMethod.GET_NETWORK_REQUEST,
    title: "One network request in full",
    description:
      "One fetch/XHR request from get_network_requests by its seq, with request and response headers and bodies up to " +
      "32000 characters each (truncated: true when longer). Secret-looking values are masked. Headers and bodies exist " +
      "for the newest 100 requests; seq restarts when the page reloads. Does not open the inspector panel.",
    inputSchema: {
      tabId,
      seq: z.number().int().min(1).describe("seq of the request, from get_network_requests"),
    },
    annotations: readOnly,
  },
];
