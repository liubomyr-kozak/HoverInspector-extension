/** Name of the symbol (Symbol.for) under which the page's capture script keeps its reader */
export const PAGE_CAPTURE_KEY = "hover-inspector:page-capture";
/** Registered by the background only for the sites an agent works on; built from entrypoints/hover-inspector-page-capture.ts */
export const PAGE_CAPTURE_SCRIPT_ID = "hover-inspector-page-capture";
export const PAGE_CAPTURE_SCRIPT_FILE = "hover-inspector-page-capture.js";

/** Capture in a tab stops this long after the agent's last capture request for it */
export const PAGE_CAPTURE_IDLE_MS = 5 * 60_000;

/** Per kind: the oldest entry is dropped beyond this */
export const PAGE_CAPTURE_MAX_ENTRIES = 500;
export const PAGE_CAPTURE_DEFAULT_LIMIT = 200;
export const PAGE_CAPTURE_MAX_TEXT = 2000;
export const PAGE_CAPTURE_MAX_STACK = 4000;
export const PAGE_CAPTURE_MAX_URL = 500;

/** A request or response body is kept up to this many characters */
export const PAGE_CAPTURE_MAX_BODY = 32_000;
/** Bodies are handed out cut to this by default, so a list of requests stays readable */
export const PAGE_CAPTURE_DEFAULT_BODY_CHARS = 4000;
/** Headers and bodies are kept for the newest this many requests: bodies are large, summaries are not */
export const PAGE_CAPTURE_MAX_DETAILS = 100;
/** A response body still not read by then (a stream, a long poll) is kept as far as it came */
export const PAGE_CAPTURE_BODY_TIMEOUT_MS = 10_000;
export const PAGE_CAPTURE_MAX_HEADERS = 60;
export const PAGE_CAPTURE_MAX_HEADER_VALUE = 1000;
