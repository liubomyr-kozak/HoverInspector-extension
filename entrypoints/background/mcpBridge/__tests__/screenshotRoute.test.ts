import { describe, expect, it } from "vitest";

import { ScreenshotRoute, chooseScreenshotRoute } from "../screenshotRoute";

describe("chooseScreenshotRoute", () => {
  it("captures the front tab as it is, whatever the flags", () => {
    expect(chooseScreenshotRoute({ tabActive: true, activate: false, debuggerAllowed: true })).toBe(ScreenshotRoute.VISIBLE);
    expect(chooseScreenshotRoute({ tabActive: true, activate: undefined, debuggerAllowed: false })).toBe(ScreenshotRoute.VISIBLE);
  });

  it("captures a background tab in place when the debugger is allowed", () => {
    expect(chooseScreenshotRoute({ tabActive: false, activate: undefined, debuggerAllowed: true })).toBe(ScreenshotRoute.DEBUGGER);
    expect(chooseScreenshotRoute({ tabActive: false, activate: false, debuggerAllowed: true })).toBe(ScreenshotRoute.DEBUGGER);
  });

  it("switches to the tab when the caller asks for it, even with the debugger allowed", () => {
    expect(chooseScreenshotRoute({ tabActive: false, activate: true, debuggerAllowed: true })).toBe(ScreenshotRoute.ACTIVATE);
  });

  it("switches to a background tab by default without the debugger", () => {
    expect(chooseScreenshotRoute({ tabActive: false, activate: undefined, debuggerAllowed: false })).toBe(ScreenshotRoute.ACTIVATE);
  });

  it("refuses a background tab without the debugger when switching is not allowed", () => {
    expect(chooseScreenshotRoute({ tabActive: false, activate: false, debuggerAllowed: false })).toBe(ScreenshotRoute.REFUSE);
  });
});
