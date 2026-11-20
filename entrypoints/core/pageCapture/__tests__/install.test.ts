import { afterEach, describe, expect, it, vi } from "vitest";

import { PAGE_CAPTURE_KEY } from "../constants";
import { installPageCapture } from "../install";
import {
  BodyState,
  CaptureCommand,
  CaptureKind,
  ConsoleLevel,
  ConsoleSource,
  type CaptureReport,
  type ConsoleEntry,
  type DetailedNetworkEntry,
  type NetworkEntry,
} from "../types";

type Control = (command: string, ...args: unknown[]) => unknown;

const control = () => (window as unknown as Record<symbol, Control | undefined>)[Symbol.for(PAGE_CAPTURE_KEY)];
const logs = (onlyProblems = false) => control()?.(CaptureCommand.READ, CaptureKind.CONSOLE, 0, 100, onlyProblems) as CaptureReport<ConsoleEntry>;
const requests = (onlyProblems = false) => control()?.(CaptureCommand.READ, CaptureKind.NETWORK, 0, 100, onlyProblems) as CaptureReport<NetworkEntry>;

const originalConsoleInfo = console.info;
const originalFetch = vi.fn();
window.fetch = originalFetch as unknown as typeof fetch;
const originalXhrSend = XMLHttpRequest.prototype.send;

describe("installPageCapture", () => {
  installPageCapture();
  const wrappedWarn = console.warn;

  afterEach(() => {
    originalFetch.mockReset();
  });

  it("offers the control function under a hidden symbol property", () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, Symbol.for(PAGE_CAPTURE_KEY));
    expect(descriptor).toMatchObject({ enumerable: false, writable: false });
    expect(Object.keys(window)).not.toContain(String(Symbol.for(PAGE_CAPTURE_KEY)));
  });

  it("does not wrap twice", () => {
    installPageCapture();
    expect(console.warn).toBe(wrappedWarn);
  });

  it("records console calls", () => {
    console.info("hello", { a: 1 });
    const entry = logs().entries.find((item) => item.text === "hello {a: 1}");
    expect(entry).toMatchObject({ level: ConsoleLevel.INFO, source: ConsoleSource.CONSOLE });
  });

  it("keeps the stack of an Error argument", () => {
    console.error("failed:", new Error("kaput"));
    const entry = logs().entries.find((item) => item.text.startsWith("failed:"));
    expect(entry?.stack).toContain("kaput");
  });

  it("records an uncaught error and an unhandled rejection", () => {
    window.dispatchEvent(new ErrorEvent("error", { message: "oops", filename: "a.js", lineno: 3, colno: 4, error: new Error("oops") }));
    const rejection = new Event("unhandledrejection") as Event & { reason: unknown };
    rejection.reason = new Error("nobody caught me");
    window.dispatchEvent(rejection);
    const sources = logs().entries.map((item) => item.source);
    expect(sources).toContain(ConsoleSource.EXCEPTION);
    expect(sources).toContain(ConsoleSource.REJECTION);
  });

  it("records an image that fails to load", () => {
    const image = document.createElement("img");
    image.setAttribute("src", "/missing.png");
    document.body.append(image);
    image.dispatchEvent(new Event("error"));
    const entry = logs().entries.find((item) => item.source === ConsoleSource.RESOURCE);
    expect(entry?.url).toContain("/missing.png");
  });

  it("filters to problems only", () => {
    console.log("plain note");
    const texts = logs(true).entries.map((item) => item.text);
    expect(texts).not.toContain("plain note");
    expect(texts.some((text) => text.startsWith("failed:"))).toBe(true);
  });

  it("records a fetch with its status and hands the page the very same promise", async () => {
    const promise = Promise.resolve(new Response("ok", { status: 404 }));
    originalFetch.mockReturnValue(promise);
    expect(fetch("/api/user", { method: "post" })).toBe(promise);
    await promise;
    expect(requests().entries.find((item) => item.url.endsWith("/api/user"))).toMatchObject({ method: "POST", status: 404, ok: false });
    expect(requests(true).entries.some((item) => item.url.endsWith("/api/user"))).toBe(true);
  });

  it("keeps a fetch's headers and bodies with secrets masked, and the page still reads the response", async () => {
    originalFetch.mockResolvedValue(
      new Response(JSON.stringify({ auditEvents: [], token: "t" }), { status: 200, headers: { "content-type": "application/json" } }),
    );
    const response = await fetch("/search/v1/audits", {
      method: "POST",
      headers: { Authorization: "Bearer secret", "Content-Type": "application/json" },
      body: JSON.stringify({ principalId: "p1", password: "x" }),
    });
    // The page reads its own copy as usual
    await expect(response.json()).resolves.toEqual({ auditEvents: [], token: "t" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const read = control()?.(CaptureCommand.READ, CaptureKind.NETWORK, 0, 100, false, { urlContains: "AUDITS", includeBodies: true }) as CaptureReport<
      DetailedNetworkEntry
    >;
    expect(read.entries).toHaveLength(1);
    const [entry] = read.entries;
    expect(entry.requestHeaders).toMatchObject({ authorization: "[redacted]", "content-type": "application/json" });
    expect(JSON.parse(entry.requestBody?.text ?? "")).toEqual({ principalId: "p1", password: "[redacted]" });
    expect(entry.responseBody).toMatchObject({ state: BodyState.DONE, contentType: "application/json" });
    expect(JSON.parse(entry.responseBody?.text ?? "")).toEqual({ auditEvents: [], token: "[redacted]" });

    const detail = control()?.(CaptureCommand.DETAIL, entry.seq) as { found: boolean; entry: DetailedNetworkEntry };
    expect(detail).toMatchObject({ found: true, entry: { seq: entry.seq, method: "POST" } });
    expect(control()?.(CaptureCommand.DETAIL, 99_999)).toEqual({ found: false });
  });

  it("filters by method and leaves bodies out unless asked", async () => {
    originalFetch.mockResolvedValue(new Response("ok"));
    await fetch("/only-get");
    const read = control()?.(CaptureCommand.READ, CaptureKind.NETWORK, 0, 100, false, { urlContains: "only-get", method: "post" }) as CaptureReport<NetworkEntry>;
    expect(read.entries).toHaveLength(0);
    const plain = control()?.(CaptureCommand.READ, CaptureKind.NETWORK, 0, 100, false, { urlContains: "only-get" }) as CaptureReport<DetailedNetworkEntry>;
    expect(plain.entries[0]).not.toHaveProperty("responseBody");
  });

  it("records a fetch that rejects and lets the page see the rejection", async () => {
    originalFetch.mockReturnValue(Promise.reject(new TypeError("Failed to fetch")));
    await expect(fetch("/down")).rejects.toThrow("Failed to fetch");
    const entry = requests().entries.find((item) => item.url.endsWith("/down"));
    expect(entry).toMatchObject({ status: null, ok: false });
    expect(entry?.error).toContain("Failed to fetch");
  });

  it("returns null for an unknown kind or command", () => {
    expect(control()?.(CaptureCommand.READ, "cookies", 0, 10, false)).toBeNull();
    expect(control()?.("explode")).toBeNull();
  });

  it("puts the page back as it was on STOP, and leaves nothing behind", () => {
    control()?.(CaptureCommand.STOP);
    expect(console.info).toBe(originalConsoleInfo);
    expect(window.fetch).toBe(originalFetch);
    expect(XMLHttpRequest.prototype.send).toBe(originalXhrSend);
    expect(control()).toBeUndefined();
    const before = console.warn;
    console.warn("after stop");
    expect(console.warn).toBe(before);
  });

  it("can be installed again after STOP, from scratch", () => {
    installPageCapture();
    console.info("second run");
    expect(logs().entries.map((item) => item.text)).toEqual(["second run"]);
    control()?.(CaptureCommand.STOP);
  });

  it("records nothing after STOP when another wrapper sits on top and cannot be removed", () => {
    installPageCapture();
    const ours = console.info;
    const theirs = vi.fn(function (this: unknown, ...args: unknown[]) {
      return Reflect.apply(ours, this, args);
    });
    console.info = theirs as unknown as typeof console.info;
    const reader = control();
    control()?.(CaptureCommand.STOP);
    expect(console.info).toBe(theirs);
    console.info("ignored");
    expect(reader?.(CaptureCommand.READ, CaptureKind.CONSOLE, 0, 10, false)).toBeNull();
    console.info = originalConsoleInfo;
  });
});
