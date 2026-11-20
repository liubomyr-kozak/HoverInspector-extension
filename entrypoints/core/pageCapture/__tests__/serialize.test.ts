import { describe, expect, it } from "vitest";

import { PAGE_CAPTURE_MAX_TEXT } from "../constants";
import { describeArgument, formatConsoleArguments, stackOf, truncate } from "../serialize";

describe("describeArgument", () => {
  it("prints a top level string as it is and a nested one quoted", () => {
    expect(describeArgument("hello")).toBe("hello");
    expect(describeArgument({ a: "x" })).toBe('{a: "x"}');
  });

  it.each([
    [null, "null"],
    [undefined, "undefined"],
    [42, "42"],
    [10n, "10n"],
    [Symbol("s"), "Symbol(s)"],
  ])("prints %s", (value, text) => {
    expect(describeArgument(value)).toBe(text);
  });

  it("names a function", () => {
    expect(describeArgument(function named() {})).toBe("[Function named]");
  });

  it("marks a circular reference instead of looping", () => {
    const loop: Record<string, unknown> = { name: "loop" };
    loop.self = loop;
    expect(describeArgument(loop)).toBe('{name: "loop", self: [Circular]}');
  });

  it("stops at a depth of two", () => {
    expect(describeArgument({ a: { b: { c: 1 } } })).toBe("{a: {b: [Object]}}");
  });

  it("cuts long arrays", () => {
    const text = describeArgument(Array.from({ length: 30 }, (_, index) => index));
    expect(text.endsWith("… 10 more]")).toBe(true);
  });

  it("describes an Error by name and message and a DOM element by selector", () => {
    expect(describeArgument(new TypeError("bad"))).toBe("TypeError: bad");
    const button = document.createElement("button");
    button.id = "go";
    button.className = "btn primary";
    expect(describeArgument(button)).toBe("<button#go.btn.primary>");
  });

  it("does not run getters or throw on a hostile object", () => {
    let called = false;
    const hostile = {
      get trap() {
        called = true;
        throw new Error("boom");
      },
    };
    expect(describeArgument(hostile)).toBe("{trap: [Getter]}");
    expect(called).toBe(false);
    const proxy = new Proxy({}, { ownKeys: () => { throw new Error("boom"); } });
    expect(describeArgument(proxy)).toBe("[Unreadable value]");
  });
});

describe("formatConsoleArguments", () => {
  it("joins the arguments with spaces", () => {
    expect(formatConsoleArguments(["count", 3, { ok: true }])).toBe("count 3 {ok: true}");
  });

  it("cuts a very long message", () => {
    const text = formatConsoleArguments(["x".repeat(PAGE_CAPTURE_MAX_TEXT * 2)]);
    expect(text.length).toBeLessThan(PAGE_CAPTURE_MAX_TEXT + 40);
    expect(text).toContain("chars)");
  });
});

describe("stackOf", () => {
  it("returns the stack of an error and nothing for other values", () => {
    expect(stackOf(new Error("x"))).toContain("Error: x");
    expect(stackOf("text")).toBeUndefined();
    expect(stackOf({ stack: "fake" })).toBeUndefined();
  });

  it("survives a throwing stack getter", () => {
    const error = new Error("x");
    Object.defineProperty(error, "stack", { get() { throw new Error("boom"); } });
    expect(stackOf(error)).toBeUndefined();
  });
});

describe("truncate", () => {
  it("leaves short text alone and says how much was cut", () => {
    expect(truncate("abc", 5)).toBe("abc");
    expect(truncate("abcdef", 3)).toBe("abc… (+3 chars)");
  });
});
