import { beforeEach, describe, expect, it, vi } from "vitest";

import { BACKUP_AUTO_SAVE_KEY, FOLDER_GONE, FOLDER_NEEDS_OK } from "@entrypoints/core/backup/autoSave";

const { saveBackupFile, saveToDownloads, usesPickedFolder } = vi.hoisted(() => ({
  saveBackupFile: vi.fn(),
  saveToDownloads: vi.fn(),
  usesPickedFolder: vi.fn(() => true),
}));
vi.mock("../saveBackupFile", () => ({ saveBackupFile, saveToDownloads, usesPickedFolder, canSaveSilently: vi.fn(), hasDownloadsPermission: vi.fn() }));

const store: Record<string, unknown> = {};
vi.stubGlobal("chrome", {
  storage: {
    local: {
      get: vi.fn(async (key: string) => ({ [key]: store[key] })),
      set: vi.fn(async (items: Record<string, unknown>) => Object.assign(store, items)),
    },
  },
});

import { autoSave, readAutoSaveSettings } from "../autoSave";

const settings = () => readAutoSaveSettings();

describe("auto-save", () => {
  beforeEach(() => {
    saveBackupFile.mockReset();
    saveToDownloads.mockReset();
    usesPickedFolder.mockReturnValue(true);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    store[BACKUP_AUTO_SAVE_KEY] = { enabled: true, folderName: "Backups" };
  });

  it("saves to the folder and says where", async () => {
    saveBackupFile.mockResolvedValue("Backups/hover-inspector-backup.json");
    await autoSave();
    expect(await settings()).toMatchObject({ lastSavedTo: "Backups/hover-inspector-backup.json", lastError: undefined });
  });

  it("keeps the backup in Downloads when the folder needs the user's OK, and says the folder needs Reconnect", async () => {
    saveBackupFile.mockResolvedValue(null);
    saveToDownloads.mockResolvedValue("Downloads/hover-inspector/hover-inspector-backup.json");
    await autoSave();
    const now = await settings();
    expect(now).toMatchObject({ lastSavedTo: "Downloads/hover-inspector/hover-inspector-backup.json", lastError: FOLDER_NEEDS_OK });
    expect(now.lastSavedAt).toBeTruthy();
  });

  it("reports the lost permission when Downloads is not allowed either", async () => {
    saveBackupFile.mockResolvedValue(null);
    saveToDownloads.mockResolvedValue(null);
    await autoSave();
    expect(await settings()).toMatchObject({ lastError: FOLDER_NEEDS_OK, lastSavedAt: undefined });
  });

  it("says a moved folder in words, not as a raw browser error", async () => {
    saveBackupFile.mockRejectedValue(new DOMException("A requested file or directory could not be found", "NotFoundError"));
    await autoSave();
    expect((await settings()).lastError).toBe(FOLDER_GONE);
  });

  it("does nothing while switched off", async () => {
    store[BACKUP_AUTO_SAVE_KEY] = { enabled: false };
    await autoSave();
    expect(saveBackupFile).not.toHaveBeenCalled();
  });
});
