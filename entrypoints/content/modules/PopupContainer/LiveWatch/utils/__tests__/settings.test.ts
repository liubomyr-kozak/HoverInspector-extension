import { describe, expect, it } from "vitest";
import { DEFAULT_PANEL, DEFAULT_WATCH_LIMIT, normalizeSettings } from "../../store";
import { WatchLogMode } from "../../types";

describe("normalizeSettings", () => {
  it("is off by default and for anything that is not a settings object", () => {
    expect(normalizeSettings(undefined)).toEqual({
      enabled: false,
      dismissedPatterns: [],
      removedSteps: {},
      mutedFields: [],
      mode: WatchLogMode.SMART,
      limit: DEFAULT_WATCH_LIMIT,
      allSites: false,
      showPathDots: true,
      panel: DEFAULT_PANEL,
    });
    expect(normalizeSettings("on").enabled).toBe(false);
    expect(normalizeSettings({ allSites: "yes" }).allSites).toBe(false);
    expect(normalizeSettings({ allSites: true }).allSites).toBe(true);
    expect(normalizeSettings({ enabled: "yes" }).enabled).toBe(false);
  });

  it("shows the path on the page unless the user turned it off", () => {
    expect(normalizeSettings({ enabled: true }).showPathDots).toBe(true);
    expect(normalizeSettings({ showPathDots: false }).showPathDots).toBe(false);
    expect(normalizeSettings({ showPathDots: "no" }).showPathDots).toBe(true);
  });

  it("ignores settings an older version stored for the removed group list controls", () => {
    const settings = normalizeSettings({ enabled: true, otherGroupsOpen: true });
    expect(settings).not.toHaveProperty("otherGroupsOpen");
  });

  it("keeps the window minimized only when it was saved as minimized", () => {
    expect(normalizeSettings({ panel: { minimized: true } }).panel.minimized).toBe(true);
    expect(normalizeSettings({ panel: { minimized: "yes" } }).panel.minimized).toBe(false);
    expect(normalizeSettings({ enabled: true }).panel.minimized).toBe(false);
  });

  it("keeps the groups on the whole panel only when the user chose it", () => {
    expect(normalizeSettings({ panel: { dockFull: true } }).panel.dockFull).toBe(true);
    expect(normalizeSettings({ panel: { dockFull: "yes" } }).panel.dockFull).toBe(false);
    expect(normalizeSettings({ enabled: true }).panel.dockFull).toBe(false);
  });

  it("keeps only whole step indices of removed steps, sorted and without repeats", () => {
    const settings = normalizeSettings({ removedSteps: { "group:a": [3, 1, 1, -2, 1.5, "x"], "group:b": [], "group:c": "no" } });
    expect(settings.removedSteps).toEqual({ "group:a": [1, 3] });
    expect(normalizeSettings({ removedSteps: ["x"] }).removedSteps).toEqual({});
  });

  it("keeps only string ids and the newest 200 of them", () => {
    const ids = Array.from({ length: 250 }, (_, i) => `p${i}`);
    const settings = normalizeSettings({ enabled: true, dismissedPatterns: [...ids, 5, null], mutedFields: ["//a"] });
    expect(settings.enabled).toBe(true);
    expect(settings.dismissedPatterns).toHaveLength(200);
    expect(settings.dismissedPatterns[0]).toBe("p50");
    expect(settings.mutedFields).toEqual(["//a"]);
  });

  it("reads settings saved by the earlier version (no mode, limit or panel)", () => {
    const settings = normalizeSettings({ enabled: true, dismissedPatterns: ["p1"], mutedFields: [] });
    expect(settings.mode).toBe(WatchLogMode.SMART);
    expect(settings.limit).toBe(DEFAULT_WATCH_LIMIT);
    expect(settings.panel).toEqual(DEFAULT_PANEL);
  });

  it("accepts only the offered limits and a sane panel layout", () => {
    expect(normalizeSettings({ limit: 2000 }).limit).toBe(2000);
    expect(normalizeSettings({ limit: 1234 }).limit).toBe(DEFAULT_WATCH_LIMIT);
    expect(normalizeSettings({ mode: "raw" }).mode).toBe(WatchLogMode.RAW);
    expect(normalizeSettings({ mode: "loud" }).mode).toBe(WatchLogMode.SMART);
    const panel = normalizeSettings({ panel: { open: false, x: -40, y: "top", width: 10, height: 900 } }).panel;
    expect(panel).toEqual({ open: false, x: 0, y: DEFAULT_PANEL.y, width: 280, height: 900, dockHeight: 0, dockFull: false, minimized: false });
    expect(normalizeSettings({ panel: { dockHeight: 180 } }).panel.dockHeight).toBe(180);
  });
});
