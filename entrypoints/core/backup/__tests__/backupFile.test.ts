import { describe, expect, it } from "vitest";

import { BACKUP_FORMAT, backupFileName, buildBackup, parseBackup } from "../backupFile";
import { BackupGroup } from "../types";

const STORAGE = {
  APP_STORE_STATE: '{"visibleFeatures":["inspector"]}',
  AUTOMATION_SCENARIO_sc_1: '{"name":"Login"}',
  AUTOMATION_SCENARIO_ex_hist_1: '{"status":"success"}',
  "automationLiveWatchLog:a": [{ id: "e1" }],
  CSS_SNAPSHOT_s1: '{"tree":{}}',
  mcpBridge: { enabled: true, port: 7777 },
  hi_automation_execution_session: { running: true },
  emptyValue: null,
};

const META = { createdAt: "2026-11-20T10:00:00.000Z", extensionVersion: "3.2.3" };

describe("buildBackup", () => {
  it("keeps only the chosen groups and never the excluded keys", () => {
    const backup = buildBackup(STORAGE, [BackupGroup.SETTINGS, BackupGroup.SNAPSHOTS], META);
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.groups).toEqual([BackupGroup.SETTINGS, BackupGroup.SNAPSHOTS]);
    expect(Object.keys(backup.data).sort()).toEqual(["APP_STORE_STATE", "AUTOMATION_SCENARIO_sc_1", "CSS_SNAPSHOT_s1"]);
  });

  it("round-trips through parseBackup with the values unchanged", () => {
    const backup = buildBackup(STORAGE, Object.values(BackupGroup), META);
    const result = parseBackup(JSON.stringify(backup));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup).toEqual(backup);
    expect(result.skippedKeys).toEqual([]);
  });
});

describe("parseBackup", () => {
  const file = (overrides: Record<string, unknown>) =>
    JSON.stringify({ format: BACKUP_FORMAT, version: 1, groups: [BackupGroup.SETTINGS], data: {}, ...overrides });

  it.each([
    ["not JSON", "{oops"],
    ["another file", JSON.stringify({ hello: "world" })],
    ["a newer version", file({ version: 2 })],
    ["a broken version", file({ version: "1" })],
    ["missing data", file({ data: [] })],
    ["missing groups", file({ groups: "settings" })],
  ])("refuses %s", (_label, text) => {
    expect(parseBackup(text).ok).toBe(false);
  });

  it("skips keys that are not allowlisted or not in a declared group", () => {
    const result = parseBackup(
      file({
        groups: [BackupGroup.SETTINGS, "fromTheFuture"],
        data: {
          APP_STORE_STATE: "{}",
          mcpBridge: { enabled: true },
          CSS_SNAPSHOT_x: "{}",
          AUTOMATION_SCENARIO_sc_1: null,
        },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.groups).toEqual([BackupGroup.SETTINGS]);
    expect(Object.keys(result.backup.data)).toEqual(["APP_STORE_STATE"]);
    expect(result.skippedKeys.sort()).toEqual(["AUTOMATION_SCENARIO_sc_1", "CSS_SNAPSHOT_x", "mcpBridge"]);
  });
});

describe("backupFileName", () => {
  it("uses the local date", () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 59))).toBe("hover-inspector-backup-2026-01-05.json");
  });
});
