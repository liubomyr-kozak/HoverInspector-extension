/** What a page-capture reader hands out: the page's console and its fetch/XHR requests */

export enum CaptureKind {
  CONSOLE = "console",
  NETWORK = "network",
}

/** The first argument of the page's capture function (see install.ts) */
export enum CaptureCommand {
  READ = "read",
  /** One request with its headers and bodies, by seq */
  DETAIL = "detail",
  STOP = "stop",
}

export enum ConsoleLevel {
  LOG = "log",
  INFO = "info",
  WARN = "warn",
  ERROR = "error",
  DEBUG = "debug",
}

export enum ConsoleSource {
  /** console.log() and its siblings */
  CONSOLE = "console",
  /** An uncaught exception (window "error" event) */
  EXCEPTION = "exception",
  /** A promise rejected with nobody to handle it */
  REJECTION = "rejection",
  /** An image, script or stylesheet that failed to load */
  RESOURCE = "resource",
}

export enum NetworkKind {
  FETCH = "fetch",
  XHR = "xhr",
}

interface CaptureEntry {
  /** Counts up from 1 for the life of the page; lets a reader ask only for what is new */
  seq: number;
  /** Epoch ms. For a request: when it started */
  time: number;
}

export interface ConsoleEntry extends CaptureEntry {
  level: ConsoleLevel;
  source: ConsoleSource;
  text: string;
  stack?: string;
  /** Where an exception or a failed resource came from */
  url?: string;
}

export interface NetworkEntry extends CaptureEntry {
  kind: NetworkKind;
  method: string;
  url: string;
  /** Null when the request got no response at all */
  status: number | null;
  /** The server answered with a 2xx or 3xx status */
  ok: boolean;
  durationMs: number;
  error?: string;
}

/** What became of a request or response body */
export enum BodyState {
  /** Still being read (a slow or streaming response) */
  PENDING = "pending",
  DONE = "done",
  /** There is none: a GET, a 204, a HEAD */
  NONE = "none",
  /** It exists but cannot be shown: binary, opaque (no-cors), a stream; `note` says which */
  UNREADABLE = "unreadable",
}

export interface CapturedBody {
  state: BodyState;
  /** The text, with secrets masked; cut to the capture limit */
  text?: string;
  /** The text is longer than what was kept or handed out */
  truncated?: boolean;
  contentType?: string;
  /** Why there is no text, e.g. "binary image/png, 5120 bytes" */
  note?: string;
}

/** Headers and bodies of one request; header values and body fields that look like secrets are masked */
export interface NetworkDetail {
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestBody: CapturedBody;
  responseBody: CapturedBody;
}

/** A request with its headers and bodies */
export type DetailedNetworkEntry = NetworkEntry & Partial<NetworkDetail>;

/** How a network read narrows and fills its entries */
export interface NetworkReadOptions {
  /** Only URLs that contain this text (case-insensitive) */
  urlContains?: string;
  /** Only this HTTP method */
  method?: string;
  /** Add headers and bodies to every entry, each body cut to `maxBodyChars` */
  includeBodies?: boolean;
  maxBodyChars?: number;
}

export interface CaptureReport<T> {
  /** The newest entries after the asked `since`, oldest first */
  entries: T[];
  /** The latest seq so far; pass it back as `since` to get only what came after */
  lastSeq: number;
  /** Entries after `since` that are not in `entries`: pushed out of the buffer or cut by the limit */
  missed: number;
}
