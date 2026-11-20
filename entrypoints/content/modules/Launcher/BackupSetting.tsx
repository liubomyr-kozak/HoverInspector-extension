import React, { useId, useState } from "react";
import { Button, Switch } from "antd";
import { IconDeviceFloppy, IconDownload, IconFolder, IconUpload } from "@tabler/icons-react";
import { toast } from "react-toastify";

import { AUTO_SAVE_FILE, AUTO_SAVE_FILE_NAME, describeAutoSave } from "@entrypoints/core/backup/autoSave";
import { BACKUP_ACTION, BackupAction, BackupActionStatus, isBackupActionResult } from "@entrypoints/core/backup/messages";
import type { BackupActionMessage, BackupActionResult } from "@entrypoints/core/backup/messages";
import { backupUsesFolder } from "@entrypoints/core/backup/folderHandle";
import { useAutoSaveSettings } from "@entrypoints/shared/utils/useAutoSaveSettings";

async function sendBackupAction(action: BackupAction): Promise<BackupActionResult> {
  const message: BackupActionMessage = { type: BACKUP_ACTION, action };
  const result: unknown = await browser.runtime.sendMessage(message);
  if (!isBackupActionResult(result)) throw new Error("No answer from the extension");
  if (result.status === BackupActionStatus.FAILED) throw new Error(result.error || "The backup failed");
  return result;
}

/**
 * Launcher setting: save all data to a folder the user picks, load a backup file, and auto-save.
 * Choosing the folder (once) opens a small window; after that saving is silent. Browsers that cannot pick a
 * folder save to Downloads/hover-inspector/ after a one-time permission window.
 */
export const BackupSetting = () => {
  const backupLabelId = useId();
  const autoSaveLabelId = useId();
  const autoSave = useAutoSaveSettings();
  const [busy, setBusy] = useState(false);
  // Not showDirectoryPicker: an http page has none, yet the background still writes to the folder
  const folderPicker = backupUsesFolder();

  const handle = (action: BackupAction) => {
    setBusy(true);
    sendBackupAction(action)
      .then((result) => {
        if (result.file) toast.success(`Saved to ${result.file}`);
      })
      .catch((error: unknown) => {
        console.error("Backup action failed", action, error);
        toast.error("The backup did not work. Reload the page and try again.");
      })
      .finally(() => setBusy(false));
  };

  const folderName = autoSave?.folderName;
  const autoSaveStatus = autoSave
    ? describeAutoSave(autoSave, folderPicker ? AUTO_SAVE_FILE_NAME : `Downloads/${AUTO_SAVE_FILE}`, (iso) =>
        new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      )
    : null;
  const statusColor = { ok: "text-gray-600", warning: "text-amber-700", error: "text-red-600" };

  return (
    // A hairline and extra space set this multi-part block apart from the single-toggle rows above it
    <div className="mt-2 border-t border-gray-200 px-1 pb-1 pt-3">
      <div className="flex items-center gap-2">
        <IconDeviceFloppy size={16} className="flex-none text-gray-600" aria-hidden="true" />
        <span id={backupLabelId} className="flex-1 text-sm font-medium text-gray-800">
          Backup
        </span>
        <span className="flex gap-2" role="group" aria-labelledby={backupLabelId}>
          <Button
            size="small"
            icon={<IconDownload size={14} aria-hidden="true" />}
            title={folderPicker ? "Save all data to the backup folder" : "Save all data to Downloads/hover-inspector"}
            disabled={busy}
            onClick={() => handle(BackupAction.SAVE_NOW)}
          >
            Save
          </Button>
          <Button
            size="small"
            icon={<IconUpload size={14} aria-hidden="true" />}
            title="Load data from a backup file"
            disabled={busy}
            onClick={() => handle(BackupAction.LOAD)}
          >
            Load…
          </Button>
        </span>
      </div>

      {/* Where backups go and whether they save by themselves: one inset group, each row a name over its detail */}
      <div className="ml-6 mt-3 divide-y divide-gray-200 rounded-md border border-gray-200 bg-gray-50">
        {folderPicker && (
          <div className="flex items-center gap-3 px-3 py-2.5">
            <IconFolder size={16} className="flex-none text-gray-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-xs text-gray-600">Folder</div>
              <div
                className={`truncate text-sm ${folderName ? "font-medium text-gray-800" : "text-gray-600"}`}
                title={folderName}
              >
                {folderName ?? "No folder chosen"}
              </div>
            </div>
            <Button size="small" disabled={busy} onClick={() => handle(BackupAction.CHOOSE_FOLDER)}>
              {folderName ? (autoSave?.lastError ? "Reconnect…" : "Change…") : "Choose…"}
            </Button>
          </div>
        )}
        <div className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div id={autoSaveLabelId} className="text-sm font-medium text-gray-800">
              Auto-save
            </div>
            {autoSaveStatus && (
              <p className={`m-0 mt-0.5 break-words text-xs leading-snug ${statusColor[autoSaveStatus.tone]}`} role="status">
                {autoSaveStatus.text}
              </p>
            )}
          </div>
          <Switch
            size="small"
            checked={autoSave?.enabled ?? false}
            disabled={autoSave === null || busy}
            onChange={(enabled) => handle(enabled ? BackupAction.ENABLE_AUTO_SAVE : BackupAction.DISABLE_AUTO_SAVE)}
            aria-labelledby={autoSaveLabelId}
          />
        </div>
      </div>
    </div>
  );
};
