import { beforeEach, describe, expect, it, vi } from "vitest";

import { BACKUP_ACTION, BackupAction } from "@entrypoints/core/backup/messages";

const { autoSave, readAutoSaveSettings, writeAutoSaveSettings, loadFolderHandle } = vi.hoisted(() => ({
  autoSave: vi.fn(),
  readAutoSaveSettings: vi.fn(),
  writeAutoSaveSettings: vi.fn(),
  loadFolderHandle: vi.fn(),
}));
vi.mock("../autoSave", () => ({ autoSave, readAutoSaveSettings, writeAutoSaveSettings }));
vi.mock("@entrypoints/core/backup/folderHandle", () => ({ loadFolderHandle }));
vi.mock("../saveBackupFile", () => ({ canSaveSilently: vi.fn(), saveBackupFile: vi.fn() }));

let listener: (message: unknown, sender: { id: string }, respond: (value: unknown) => void) => boolean | void = () => undefined;
vi.stubGlobal("chrome", {
  runtime: { id: "ext", onMessage: { addListener: (fn: typeof listener) => (listener = fn) } },
  windows: { create: vi.fn() },
});

import { registerBackupActions } from "../actions";

registerBackupActions();
const send = (action: BackupAction) =>
  new Promise((resolve) => listener({ type: BACKUP_ACTION, action }, { id: "ext" }, resolve));

describe("backup actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadFolderHandle.mockResolvedValue({ name: "Backups" });
  });

  it("Reconnect after a failed auto-save turns auto-save back on and saves at once", async () => {
    readAutoSaveSettings.mockResolvedValue({ enabled: false, lastError: "needs OK" });
    await send(BackupAction.USE_FOLDER);
    expect(writeAutoSaveSettings).toHaveBeenCalledWith({ folderName: "Backups", lastError: undefined, enabled: true });
    expect(autoSave).toHaveBeenCalled();
  });

  it("choosing a folder with auto-save off and no error leaves auto-save off", async () => {
    readAutoSaveSettings.mockResolvedValue({ enabled: false });
    await send(BackupAction.USE_FOLDER);
    expect(writeAutoSaveSettings).toHaveBeenCalledWith({ folderName: "Backups", lastError: undefined });
    expect(autoSave).not.toHaveBeenCalled();
  });

  it("switching auto-save off clears an old error", async () => {
    await send(BackupAction.DISABLE_AUTO_SAVE);
    expect(writeAutoSaveSettings).toHaveBeenCalledWith({ enabled: false, lastError: undefined });
  });
});
