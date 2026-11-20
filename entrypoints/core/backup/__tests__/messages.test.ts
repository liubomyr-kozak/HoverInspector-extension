import { describe, expect, it } from "vitest";

import {
  BACKUP_ACTION,
  BackupAction,
  BackupActionStatus,
  isBackupActionMessage,
  isBackupActionResult,
} from "../messages";

describe("isBackupActionMessage", () => {
  it("accepts every known action", () => {
    for (const action of Object.values(BackupAction)) {
      expect(isBackupActionMessage({ type: BACKUP_ACTION, action })).toBe(true);
    }
  });

  it.each([null, "saveNow", { type: BACKUP_ACTION }, { type: BACKUP_ACTION, action: "wipe" }, { type: "x", action: "saveNow" }])(
    "refuses %j",
    (message) => {
      expect(isBackupActionMessage(message)).toBe(false);
    },
  );
});

describe("isBackupActionResult", () => {
  it("needs a known status", () => {
    expect(isBackupActionResult({ status: BackupActionStatus.DONE, file: "hover-inspector/a.json" })).toBe(true);
    expect(isBackupActionResult({ status: "ok" })).toBe(false);
    expect(isBackupActionResult(undefined)).toBe(false);
  });
});
