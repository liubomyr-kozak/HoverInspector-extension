import {
  PAGE_CAPTURE_BODY_TIMEOUT_MS,
  PAGE_CAPTURE_DEFAULT_BODY_CHARS,
  PAGE_CAPTURE_KEY,
  PAGE_CAPTURE_MAX_BODY,
  PAGE_CAPTURE_MAX_DETAILS,
  PAGE_CAPTURE_MAX_ENTRIES,
} from "./constants";
import {
  describeRequestBody,
  headerPairs,
  isTextual,
  maskHeaders,
  noBody,
  parseRawHeaders,
  readStreamText,
  textBody,
  unreadableBody,
} from "./bodies";
import { createRingBuffer, type RingBuffer } from "./ringBuffer";
import { describeArgument, formatConsoleArguments, stackOf, truncate, truncateUrl } from "./serialize";
import {
  BodyState,
  CaptureCommand,
  CaptureKind,
  ConsoleLevel,
  ConsoleSource,
  NetworkKind,
  type CapturedBody,
  type ConsoleEntry,
  type DetailedNetworkEntry,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkReadOptions,
} from "./types";

/**
 * Runs in the page's own JavaScript world, only in a tab an AI agent works in (the background injects it, see
 * background/pageCapture.ts). It records console calls, uncaught errors and fetch/XHR requests into two small
 * buffers, and offers one function under a Symbol.for key that the background calls with
 * scripting.executeScript: READ returns entries, DETAIL one request with its headers and bodies, STOP puts the
 * page's APIs back, drops the buffers and removes the function itself. Nothing is posted to the page and no
 * storage is read. Request and response headers and bodies are kept for the newest PAGE_CAPTURE_MAX_DETAILS
 * requests, with secret values masked before they are stored (bodies.ts); a response body is read from a copy,
 * so the page's own reading is untouched. Every wrapper calls the original with the original arguments and
 * `this`, and none of our own work may throw into the page.
 */

const CONSOLE_LEVELS: readonly ConsoleLevel[] = [
  ConsoleLevel.LOG,
  ConsoleLevel.INFO,
  ConsoleLevel.WARN,
  ConsoleLevel.ERROR,
  ConsoleLevel.DEBUG,
];

const PROBLEM_LEVELS = new Set<string>([ConsoleLevel.WARN, ConsoleLevel.ERROR]);

const isProblemLog = (entry: ConsoleEntry) => entry.source !== ConsoleSource.CONSOLE || PROBLEM_LEVELS.has(entry.level);
const isFailedRequest = (entry: NetworkEntry) => !entry.ok;

type Control = (command: unknown, ...args: unknown[]) => unknown;

export function installPageCapture(target: Window & typeof globalThis = window): void {
  const key = Symbol.for(PAGE_CAPTURE_KEY);
  // Injected again while recording (the agent came back to the tab): never wrap the wrappers
  if (Object.prototype.hasOwnProperty.call(target, key)) return;

  let logs: RingBuffer<ConsoleEntry> = createRingBuffer(PAGE_CAPTURE_MAX_ENTRIES);
  let requests: RingBuffer<NetworkEntry> = createRingBuffer(PAGE_CAPTURE_MAX_ENTRIES);
  // Headers and bodies by seq, oldest first; a body that is still being read is filled in later
  let details = new Map<number, NetworkDetail>();
  // Taken now: the page may replace these later
  const now = Date.now.bind(Date);
  const tick = performance.now.bind(performance);

  // A wrapper that someone else wrapped over cannot be taken off: after STOP it stays in the chain and
  // records nothing
  let active = true;
  let undo: Array<() => void> = [];

  // A toString or getter of the page that logs again must not be recorded recursively
  let busy = false;
  const safely = (work: () => void) => {
    if (busy) return;
    busy = true;
    try {
      work();
    } catch {
      // Capture is best effort: never let it reach the page
    } finally {
      busy = false;
    }
  };

  const absoluteUrl = (raw: unknown): string => {
    try {
      const text = raw instanceof URL ? raw.href : String(raw);
      return truncateUrl(new URL(text, target.location.href).href);
    } catch {
      return truncateUrl(String(raw));
    }
  };

  const start = () => {
    const recording = () => active;

    for (const level of CONSOLE_LEVELS) {
      const original = target.console[level];
      if (typeof original !== "function") continue;
      const wrapper = function (this: unknown, ...args: unknown[]) {
        if (recording()) {
          safely(() => {
            const error = args.find((arg) => stackOf(arg) !== undefined);
            logs.push({
              time: now(),
              level,
              source: ConsoleSource.CONSOLE,
              text: formatConsoleArguments(args),
              stack: error === undefined ? undefined : stackOf(error),
            });
          });
        }
        return Reflect.apply(original, this, args);
      };
      target.console[level] = wrapper;
      undo.push(() => {
        if (target.console[level] === wrapper) target.console[level] = original;
      });
    }

    // Capture phase: a failed <img>/<script>/<link> does not bubble, only an uncaught error does
    const onError = (event: Event) =>
      safely(() => {
        if (event instanceof ErrorEvent) {
          logs.push({
            time: now(),
            level: ConsoleLevel.ERROR,
            source: ConsoleSource.EXCEPTION,
            text: truncate(event.message, 2000),
            stack: stackOf(event.error),
            url: truncateUrl(`${event.filename}:${event.lineno}:${event.colno}`),
          });
          return;
        }
        const element = event.target;
        if (!(element instanceof Element)) return;
        const source = element.getAttribute("src") ?? element.getAttribute("href") ?? "";
        logs.push({
          time: now(),
          level: ConsoleLevel.ERROR,
          source: ConsoleSource.RESOURCE,
          text: `Failed to load <${element.tagName.toLowerCase()}>`,
          url: source ? absoluteUrl(source) : undefined,
        });
      });
    const onRejection = (event: PromiseRejectionEvent) =>
      safely(() => {
        logs.push({
          time: now(),
          level: ConsoleLevel.ERROR,
          source: ConsoleSource.REJECTION,
          text: `Uncaught (in promise) ${describeArgument(event.reason)}`,
          stack: stackOf(event.reason),
        });
      });
    target.addEventListener("error", onError, true);
    target.addEventListener("unhandledrejection", onRejection);
    undo.push(() => {
      target.removeEventListener("error", onError, true);
      target.removeEventListener("unhandledrejection", onRejection);
    });

    /** Stores the request and its headers and bodies; returns the detail to fill a late body into */
    const recordRequest = (
      entry: Omit<NetworkEntry, "seq" | "durationMs">,
      startedTick: number,
      detail: NetworkDetail,
    ): NetworkDetail | null => {
      if (!recording()) return null;
      let stored: NetworkDetail | null = null;
      safely(() => {
        const seq = requests.push({ ...entry, durationMs: Math.round(tick() - startedTick) });
        details.set(seq, detail);
        // Map keeps insertion order: the first key is the oldest
        if (details.size > PAGE_CAPTURE_MAX_DETAILS) details.delete(details.keys().next().value as number);
        stored = detail;
      });
      return stored;
    };

    const contentTypeOf = (pairs: Array<[string, string]>) =>
      pairs.find(([name]) => name.toLowerCase() === "content-type")?.[1];

    /** A response body read from a copy of the response, after the entry was stored */
    const readResponseBody = (response: Response, method: string, detail: NetworkDetail) => {
      const contentType = response.headers.get("content-type") ?? undefined;
      const length = response.headers.get("content-length");
      if (response.type === "opaque" || response.type === "opaqueredirect") {
        detail.responseBody = unreadableBody("opaque response (no-cors): the browser hides it");
        return;
      }
      if (method === "HEAD" || response.status === 204 || response.status === 304) {
        detail.responseBody = noBody();
        return;
      }
      if (!isTextual(contentType)) {
        detail.responseBody = unreadableBody(`binary ${contentType}${length ? `, ${length} bytes` : ""}`, contentType);
        return;
      }
      const copy = response.clone();
      if (!copy.body) {
        detail.responseBody = noBody();
        return;
      }
      readStreamText(copy.body, PAGE_CAPTURE_BODY_TIMEOUT_MS).then(
        ({ text, truncated }) => {
          detail.responseBody = text || truncated ? textBody(text, contentType, truncated) : noBody();
        },
        () => {
          detail.responseBody = unreadableBody("could not be read", contentType);
        },
      );
    };

    const originalFetch = target.fetch;
    if (typeof originalFetch === "function") {
      const wrapper = function (this: unknown, ...args: Parameters<typeof fetch>) {
        const startedAt = now();
        const startedTick = tick();
        let method = "GET";
        let url = "";
        const detail: NetworkDetail = { requestHeaders: {}, responseHeaders: {}, requestBody: noBody(), responseBody: noBody() };
        safely(() => {
          const [input, init] = args;
          const isRequest = typeof Request !== "undefined" && input instanceof Request;
          method = String(init?.method ?? (isRequest ? input.method : "GET")).toUpperCase();
          url = absoluteUrl(isRequest ? input.url : input);
          const pairs = [...(isRequest ? headerPairs(input.headers) : []), ...headerPairs(init?.headers)];
          detail.requestHeaders = maskHeaders(pairs);
          const contentType = contentTypeOf(pairs);
          if (init?.body !== undefined && init.body !== null) {
            detail.requestBody = describeRequestBody(init.body, contentType);
          } else if (isRequest && input.body) {
            // A Request carries its own body: read a copy taken before fetch uses it up
            const copy = input.clone().body;
            detail.requestBody = { state: BodyState.PENDING };
            if (copy) {
              readStreamText(copy, PAGE_CAPTURE_BODY_TIMEOUT_MS).then(
                ({ text, truncated }) => (detail.requestBody = textBody(text, contentType, truncated)),
                () => (detail.requestBody = unreadableBody("could not be read", contentType)),
              );
            }
          }
        });
        const result: Promise<Response> = Reflect.apply(originalFetch, this, args);
        // A derived promise with both handlers: it never rejects, and the page still gets `result` itself. It is
        // attached first, so the response is copied before the page can read its body.
        result.then(
          (response) => {
            const stored = recordRequest(
              { time: startedAt, kind: NetworkKind.FETCH, method, url, status: response.status, ok: response.ok },
              startedTick,
              detail,
            );
            if (!stored) return;
            safely(() => {
              stored.responseHeaders = maskHeaders(response.headers.entries());
              stored.responseBody = { state: BodyState.PENDING };
              readResponseBody(response, method, stored);
            });
          },
          (error: unknown) =>
            recordRequest(
              { time: startedAt, kind: NetworkKind.FETCH, method, url, status: null, ok: false, error: describeArgument(error) },
              startedTick,
              detail,
            ),
        );
        return result;
      };
      target.fetch = wrapper;
      undo.push(() => {
        if (target.fetch === wrapper) target.fetch = originalFetch;
      });
    }

    const xhrPrototype = target.XMLHttpRequest?.prototype;
    if (xhrPrototype) {
      const originalOpen = xhrPrototype.open;
      const originalSend = xhrPrototype.send;
      const originalSetHeader = xhrPrototype.setRequestHeader;
      const opened = new WeakMap<XMLHttpRequest, { method: string; url: string; headers: Array<[string, string]> }>();

      const open = function (this: XMLHttpRequest, ...args: unknown[]) {
        if (recording()) {
          safely(() => opened.set(this, { method: String(args[0]).toUpperCase(), url: absoluteUrl(args[1]), headers: [] }));
        }
        return Reflect.apply(originalOpen, this, args);
      } as typeof xhrPrototype.open;

      const setRequestHeader = function (this: XMLHttpRequest, ...args: unknown[]) {
        if (recording()) safely(() => opened.get(this)?.headers.push([String(args[0]), String(args[1])]));
        return Reflect.apply(originalSetHeader, this, args);
      } as typeof xhrPrototype.setRequestHeader;

      /** The response of a finished XHR as text, as far as its responseType allows */
      const xhrResponseBody = (xhr: XMLHttpRequest): CapturedBody => {
        const contentType = xhr.getResponseHeader("content-type") ?? undefined;
        if (xhr.status === 0) return noBody();
        if (xhr.responseType === "" || xhr.responseType === "text") {
          return xhr.responseText ? textBody(xhr.responseText.slice(0, PAGE_CAPTURE_MAX_BODY + 1), contentType) : noBody();
        }
        if (xhr.responseType === "json") return xhr.response === null ? noBody() : textBody(JSON.stringify(xhr.response), contentType);
        return unreadableBody(`${xhr.responseType} response`, contentType);
      };

      const send = function (this: XMLHttpRequest, ...args: unknown[]) {
        if (recording()) {
          safely(() => {
            const info = opened.get(this);
            if (!info) return;
            const requestBody = describeRequestBody(args[0], contentTypeOf(info.headers));
            const requestHeaders = maskHeaders(info.headers);
            const startedAt = now();
            const startedTick = tick();
            let failure: string | undefined;
            for (const type of ["error", "abort", "timeout"]) this.addEventListener(type, () => (failure = type), { once: true });
            this.addEventListener(
              "loadend",
              () =>
                recordRequest(
                  {
                    time: startedAt,
                    kind: NetworkKind.XHR,
                    method: info.method,
                    url: info.url,
                    status: this.status === 0 ? null : this.status,
                    ok: this.status >= 200 && this.status < 400,
                    error: failure,
                  },
                  startedTick,
                  {
                    requestHeaders,
                    requestBody,
                    responseHeaders: maskHeaders(parseRawHeaders(this.getAllResponseHeaders())),
                    responseBody: xhrResponseBody(this),
                  },
                ),
              { once: true },
            );
          });
        }
        return Reflect.apply(originalSend, this, args);
      } as typeof xhrPrototype.send;

      xhrPrototype.open = open;
      xhrPrototype.send = send;
      xhrPrototype.setRequestHeader = setRequestHeader;
      undo.push(() => {
        if (xhrPrototype.open === open) xhrPrototype.open = originalOpen;
        if (xhrPrototype.send === send) xhrPrototype.send = originalSend;
        if (xhrPrototype.setRequestHeader === setRequestHeader) xhrPrototype.setRequestHeader = originalSetHeader;
      });
    }
  };

  const stop = () => {
    active = false;
    for (const restore of undo) {
      try {
        restore();
      } catch {
        // Nothing more to do for this one
      }
    }
    undo = [];
    // Nothing the page did stays in memory once the agent is gone
    logs = createRingBuffer(PAGE_CAPTURE_MAX_ENTRIES);
    requests = createRingBuffer(PAGE_CAPTURE_MAX_ENTRIES);
    details = new Map();
    // The page is left as it was; a later injection starts from scratch
    delete (target as unknown as Record<symbol, unknown>)[key];
  };

  /** A body cut to `max` characters for handing out */
  const cutBody = (body: CapturedBody, max: number): CapturedBody =>
    body.text !== undefined && body.text.length > max ? { ...body, text: body.text.slice(0, max), truncated: true } : { ...body };

  const withDetail = (entry: NetworkEntry, maxChars: number): DetailedNetworkEntry => {
    const detail = details.get(entry.seq);
    if (!detail) return entry;
    return {
      ...entry,
      requestHeaders: { ...detail.requestHeaders },
      responseHeaders: { ...detail.responseHeaders },
      requestBody: cutBody(detail.requestBody, maxChars),
      responseBody: cutBody(detail.responseBody, maxChars),
    };
  };

  const networkOptions = (raw: unknown): NetworkReadOptions => {
    if (typeof raw !== "object" || raw === null) return {};
    const { urlContains, method, includeBodies, maxBodyChars } = raw as Record<string, unknown>;
    return {
      urlContains: typeof urlContains === "string" && urlContains ? urlContains.toLowerCase() : undefined,
      method: typeof method === "string" && method ? method.toUpperCase() : undefined,
      includeBodies: includeBodies === true,
      maxBodyChars: typeof maxBodyChars === "number" && maxBodyChars > 0 ? maxBodyChars : PAGE_CAPTURE_DEFAULT_BODY_CHARS,
    };
  };

  const readNetwork = (since: number, count: number, onlyProblems: boolean, rawOptions: unknown) => {
    const options = networkOptions(rawOptions);
    const accept = (entry: NetworkEntry) =>
      (!onlyProblems || isFailedRequest(entry)) &&
      (!options.urlContains || entry.url.toLowerCase().includes(options.urlContains)) &&
      (!options.method || entry.method === options.method);
    const report = requests.read(since, count, accept);
    if (!options.includeBodies) return report;
    return { ...report, entries: report.entries.map((entry) => withDetail(entry, options.maxBodyChars ?? PAGE_CAPTURE_DEFAULT_BODY_CHARS)) };
  };

  const read = (kind: unknown, since: unknown, limit: unknown, onlyProblems: unknown, options: unknown) => {
    if (!active) return null;
    const after = typeof since === "number" && Number.isFinite(since) ? since : 0;
    const count = typeof limit === "number" && Number.isFinite(limit) ? limit : PAGE_CAPTURE_MAX_ENTRIES;
    if (kind === CaptureKind.CONSOLE) return logs.read(after, count, onlyProblems === true ? isProblemLog : undefined);
    if (kind === CaptureKind.NETWORK) return readNetwork(after, count, onlyProblems === true, options);
    return null;
  };

  /** One request in full; `found: false` when it is no longer kept */
  const detailOf = (seq: unknown) => {
    if (!active) return null;
    const entry = typeof seq === "number" ? requests.find(seq) : null;
    return entry ? { found: true, entry: withDetail(entry, PAGE_CAPTURE_MAX_BODY), hasDetail: details.has(entry.seq) } : { found: false };
  };

  const control: Control = (command, ...args) => {
    if (command === CaptureCommand.STOP) return stop();
    if (command === CaptureCommand.READ) return read(args[0], args[1], args[2], args[3], args[4]);
    if (command === CaptureCommand.DETAIL) return detailOf(args[0]);
    return null;
  };

  start();
  // Not enumerable and not writable: the page cannot list or swap it by accident. Configurable, so STOP can remove it
  Object.defineProperty(target, key, { value: control, enumerable: false, writable: false, configurable: true });
}
