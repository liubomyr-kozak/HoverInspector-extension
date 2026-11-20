import {
  PAGE_CAPTURE_MAX_BODY,
  PAGE_CAPTURE_MAX_HEADER_VALUE,
  PAGE_CAPTURE_MAX_HEADERS,
} from "./constants";
import { BodyState, type CapturedBody } from "./types";

/**
 * Request and response bodies and headers, as the page's capture script keeps them. Values that look like
 * secrets (auth headers, cookies, tokens, passwords) are masked before anything is stored, so they never reach
 * the buffer, the background or an agent. Runs in the page: nothing here may throw into it.
 */

export const REDACTED = "[redacted]";

/** Header names whose values are credentials */
const SECRET_HEADER = /^(authorization|proxy-authorization|cookie|set-cookie)$|token|secret|api-?key|session|password|csrf|xsrf/i;

/** Body field names whose values are credentials (compared without case, dashes and underscores) */
const SECRET_FIELD = /password|passwd|secret|token|apikey|authorization|cookie|sessionid|credential|cvv|cardnumber|otp/;

/** A field or key name that usually holds a credential (password, token, card number…) */
export const isSecretField = (name: string) => SECRET_FIELD.test(name.toLowerCase().replace(/[-_\s]/g, ""));

/** `"secret": "..."` pairs in JSON text that could not be parsed (a body cut short) */
const JSON_STRING_PAIR = /("((?:[^"\\]|\\.)*)"\s*:\s*)"(?:[^"\\]|\\.)*"/g;

const TEXTUAL = /^(text\/|application\/(json|[\w.+-]*\+json|xml|[\w.+-]*\+xml|javascript|ecmascript|x-www-form-urlencoded|graphql))/i;

/** A body of this content type can be shown as text; an unknown type is tried as text too */
export const isTextual = (contentType: string | null | undefined): boolean => !contentType || TEXTUAL.test(contentType.trim());

const capHeaderValue = (value: string) => value.slice(0, PAGE_CAPTURE_MAX_HEADER_VALUE);

/** Header pairs as a plain object, secret values masked, lowercase names, at most PAGE_CAPTURE_MAX_HEADERS */
export function maskHeaders(pairs: Iterable<[string, string]>): Record<string, string> {
  const headers: Record<string, string> = {};
  let count = 0;
  for (const [rawName, value] of pairs) {
    if (count >= PAGE_CAPTURE_MAX_HEADERS) break;
    const name = String(rawName).toLowerCase().slice(0, 100);
    headers[name] = SECRET_HEADER.test(name) ? REDACTED : capHeaderValue(String(value));
    count += 1;
  }
  return headers;
}

/** The raw response headers of an XHR (`getAllResponseHeaders()`) as pairs */
export function parseRawHeaders(raw: string): Array<[string, string]> {
  return raw
    .split(/\r?\n/)
    .map((line) => {
      const colon = line.indexOf(":");
      return colon > 0 ? ([line.slice(0, colon).trim(), line.slice(colon + 1).trim()] as [string, string]) : null;
    })
    .filter((pair): pair is [string, string] => pair !== null);
}

/** Headers given to fetch (a Headers object, pairs or a plain object) as pairs; never throws */
export function headerPairs(init: unknown): Array<[string, string]> {
  try {
    if (!init) return [];
    if (typeof Headers !== "undefined" && init instanceof Headers) return Array.from(init.entries());
    if (Array.isArray(init)) return init.filter((pair) => Array.isArray(pair) && pair.length === 2).map(([name, value]) => [String(name), String(value)]);
    if (typeof init === "object") return Object.entries(init as Record<string, unknown>).map(([name, value]) => [name, String(value)]);
  } catch {
    // A header object of the page that throws: no headers
  }
  return [];
}

function maskJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskJsonValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, isSecretField(key) ? REDACTED : maskJsonValue(item)]),
    );
  }
  return value;
}

/** Masks secret fields of a JSON, form or plain text body. A JSON cut short is masked pair by pair. */
export function maskBodyText(text: string, contentType?: string): string {
  const type = contentType?.toLowerCase() ?? "";
  try {
    if (type.includes("x-www-form-urlencoded")) {
      const form = new URLSearchParams(text);
      for (const key of Array.from(form.keys())) if (isSecretField(key)) form.set(key, REDACTED);
      return form.toString();
    }
    const trimmed = text.trimStart();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) return JSON.stringify(maskJsonValue(JSON.parse(text)));
  } catch {
    // Not complete JSON: fall through to the pair by pair masking
  }
  return text.replace(JSON_STRING_PAIR, (pair, prefix: string, key: string) => (isSecretField(key) ? `${prefix}"${REDACTED}"` : pair));
}

/** A body cut to the capture limit and masked */
export function textBody(text: string, contentType?: string, truncated = false): CapturedBody {
  const kept = text.length > PAGE_CAPTURE_MAX_BODY;
  return {
    state: BodyState.DONE,
    text: maskBodyText(kept ? text.slice(0, PAGE_CAPTURE_MAX_BODY) : text, contentType),
    ...(truncated || kept ? { truncated: true } : {}),
    ...(contentType ? { contentType } : {}),
  };
}

export const noBody = (): CapturedBody => ({ state: BodyState.NONE });

export const unreadableBody = (note: string, contentType?: string): CapturedBody => ({
  state: BodyState.UNREADABLE,
  note,
  ...(contentType ? { contentType } : {}),
});

const byteLength = (value: { byteLength: number }) => `${value.byteLength} bytes`;

/** The body a page handed to fetch or XHR.send, as far as it can be read without consuming it */
export function describeRequestBody(body: unknown, contentType?: string): CapturedBody {
  try {
    if (body === undefined || body === null) return noBody();
    if (typeof body === "string") return textBody(body, contentType);
    if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
      return textBody(body.toString(), "application/x-www-form-urlencoded");
    }
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      const fields: Record<string, string> = {};
      for (const [name, value] of body.entries()) {
        fields[name] = typeof value === "string" ? value : `[file ${value.name || "blob"}, ${value.size} bytes]`;
      }
      return textBody(JSON.stringify(fields), "multipart/form-data");
    }
    if (typeof Blob !== "undefined" && body instanceof Blob) return unreadableBody(`blob ${body.type || "untyped"}, ${body.size} bytes`, body.type);
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return unreadableBody(`binary, ${byteLength(body)}`, contentType);
    if (typeof ReadableStream !== "undefined" && body instanceof ReadableStream) return unreadableBody("stream", contentType);
    if (typeof Document !== "undefined" && body instanceof Document) return unreadableBody("document", contentType);
    return textBody(String(body), contentType);
  } catch {
    return unreadableBody("could not be read");
  }
}

/**
 * Reads a body stream as text up to the capture limit, then lets go of it: a stream that never ends (SSE, long
 * poll) is kept as far as it came within `timeoutMs`.
 */
export async function readStreamText(
  stream: ReadableStream<Uint8Array>,
  timeoutMs: number,
): Promise<{ text: string; truncated: boolean }> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let truncated = false;
  const deadline = Date.now() + timeoutMs;
  try {
    while (text.length <= PAGE_CAPTURE_MAX_BODY) {
      const left = deadline - Date.now();
      if (left <= 0) {
        truncated = true;
        break;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), left);
      });
      const chunk = await Promise.race([reader.read(), timeout]);
      clearTimeout(timer);
      if (chunk === null) {
        truncated = true;
        break;
      }
      if (chunk.done) return { text: text + decoder.decode(), truncated };
      text += decoder.decode(chunk.value, { stream: true });
    }
    truncated = truncated || text.length > PAGE_CAPTURE_MAX_BODY;
    return { text: text.slice(0, PAGE_CAPTURE_MAX_BODY), truncated };
  } finally {
    // Our copy only: the page's own copy of the body is not affected
    reader.cancel().catch(() => undefined);
  }
}
