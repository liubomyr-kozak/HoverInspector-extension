import { describe, expect, it } from "vitest";

import {
  BACKUP_AUTO_SAVE_KEY,
  BACKUP_BLOB_URL_REQUEST,
  describeAutoSave,
  FOLDER_NEEDS_OK,
  isBlobUrlRequest,
  isBlobUrlResponse,
  parseAutoSaveSettings,
} from "../autoSave";
import { classifyKey } from "../backupKeys";

describe("parseAutoSaveSettings", () => {
  it.each([undefined, null, "on", [], { enabled: "true" }])("treats %j as off", (value) => {
    expect(parseAutoSaveSettings(value).enabled).toBe(false);
  });

  it("keeps valid fields and drops malformed ones", () => {
    expect(parseAutoSaveSettings({ enabled: true, lastSavedAt: "2026-11-20T10:00:00.000Z", lastError: 5, folderName: "Backups" })).toEqual({
      enabled: true,
      lastSavedAt: "2026-11-20T10:00:00.000Z",
      lastError: undefined,
      folderName: "Backups",
    });
  });

  it("is never part of a backup, so an import cannot switch it on", () => {
    expect(classifyKey(BACKUP_AUTO_SAVE_KEY)).toBeNull();
  });
});

describe("offscreen messages", () => {
  it("accepts only a well-formed request", () => {
    expect(isBlobUrlRequest({ type: BACKUP_BLOB_URL_REQUEST, json: "{}" })).toBe(true);
    expect(isBlobUrlRequest({ type: BACKUP_BLOB_URL_REQUEST, json: 1 })).toBe(false);
    expect(isBlobUrlRequest({ type: "other", json: "{}" })).toBe(false);
  });

  it("accepts only a blob URL as the answer", () => {
    expect(isBlobUrlResponse({ url: "blob:chrome-extension://id/uuid" })).toBe(true);
    expect(isBlobUrlResponse({ url: "https://example.com/file.json" })).toBe(false);
    expect(isBlobUrlResponse(undefined)).toBe(false);
  });
});

describe("describeAutoSave", () => {
  const time = () => "10:02";
  const target = "hover-inspector-backup.json";

  it("says when and where the last save went", () => {
    expect(describeAutoSave({ enabled: true, lastSavedAt: "x", lastSavedTo: "Backups/a.json" }, target, time)).toEqual({
      text: "Saved 10:02 · Backups/a.json",
      tone: "ok",
    });
    expect(describeAutoSave({ enabled: true }, target, time)).toEqual({ text: target, tone: "ok" });
  });

  it("warns when the backup went to Downloads because the folder needs Reconnect", () => {
    const status = describeAutoSave(
      { enabled: true, lastSavedAt: "x", lastSavedTo: "Downloads/hover-inspector/a.json", lastError: FOLDER_NEEDS_OK },
      target,
      time,
    );
    expect(status).toEqual({ text: `Saved 10:02 to Downloads/hover-inspector/a.json. ${FOLDER_NEEDS_OK}`, tone: "warning" });
  });

  it("shows why a save failed even with auto-save off, and nothing else when it is off", () => {
    expect(describeAutoSave({ enabled: false, lastError: FOLDER_NEEDS_OK }, target, time)).toEqual({
      text: `Not saved: ${FOLDER_NEEDS_OK}`,
      tone: "error",
    });
    expect(describeAutoSave({ enabled: false, lastSavedAt: "x" }, target, time)).toBeNull();
  });

  it("reads lastSavedTo back", () => {
    expect(parseAutoSaveSettings({ enabled: true, lastSavedTo: "Backups/a.json" }).lastSavedTo).toBe("Backups/a.json");
  });
});
