import { PAGE_CAPTURE_MAX_STACK, PAGE_CAPTURE_MAX_TEXT, PAGE_CAPTURE_MAX_URL } from "./constants";

/**
 * Turns console arguments into text without keeping any reference to the page's objects and without
 * ever throwing: a getter, a Proxy or a toString of the page may throw, and the page's own console
 * call must go on regardless.
 */

const MAX_DEPTH = 2;
const MAX_KEYS = 20;
const MAX_ITEMS = 20;

export const truncate = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max)}… (+${text.length - max} chars)` : text;

export const truncateUrl = (url: string): string => truncate(url, PAGE_CAPTURE_MAX_URL);

const isError = (value: unknown): value is Error =>
  value instanceof Error || Object.prototype.toString.call(value) === "[object Error]";

const isNode = (value: unknown): value is Node => typeof Node !== "undefined" && value instanceof Node;

function describeNode(node: Node): string {
  if (node instanceof Element) {
    const id = node.id ? `#${node.id}` : "";
    const classes = typeof node.className === "string" && node.className.trim() ? `.${node.className.trim().split(/\s+/).join(".")}` : "";
    return `<${node.tagName.toLowerCase()}${id}${classes}>`;
  }
  return `[${node.nodeName}]`;
}

function describeValue(value: unknown, depth: number, seen: WeakSet<object>, top: boolean): string {
  if (typeof value === "string") return top ? value : JSON.stringify(truncate(value, PAGE_CAPTURE_MAX_TEXT));
  if (value === null || value === undefined) return String(value);
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "symbol") return value.toString();
  if (typeof value === "function") return `[Function ${value.name || "anonymous"}]`;
  if (typeof value !== "object") return String(value);

  if (isError(value)) return `${value.name}: ${value.message}`;
  if (isNode(value)) return describeNode(value);
  if (seen.has(value)) return "[Circular]";
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? `[Array(${value.length})]` : "[Object]";
  seen.add(value);

  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ITEMS).map((item) => describeValue(item, depth + 1, seen, false));
    if (value.length > MAX_ITEMS) items.push(`… ${value.length - MAX_ITEMS} more`);
    return `[${items.join(", ")}]`;
  }

  const parts: string[] = [];
  const keys = Object.keys(value);
  for (const key of keys.slice(0, MAX_KEYS)) {
    // Read data properties only: calling a getter could run page code or throw
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    const text = descriptor && "value" in descriptor ? describeValue(descriptor.value, depth + 1, seen, false) : "[Getter]";
    parts.push(`${key}: ${text}`);
  }
  if (keys.length > MAX_KEYS) parts.push(`… ${keys.length - MAX_KEYS} more`);
  return `{${parts.join(", ")}}`;
}

/** One argument as text; never throws */
export function describeArgument(value: unknown): string {
  try {
    return describeValue(value, 0, new WeakSet(), true);
  } catch {
    return "[Unreadable value]";
  }
}

/** The text of a console call: arguments joined by spaces, like the DevTools console prints them */
export function formatConsoleArguments(args: readonly unknown[]): string {
  return truncate(args.map(describeArgument).join(" "), PAGE_CAPTURE_MAX_TEXT);
}

/** The stack of an Error argument or a rejection reason, when it has one */
export function stackOf(value: unknown): string | undefined {
  try {
    if (isError(value) && typeof value.stack === "string" && value.stack) return truncate(value.stack, PAGE_CAPTURE_MAX_STACK);
  } catch {
    // A page may define stack as a throwing getter
  }
  return undefined;
}
