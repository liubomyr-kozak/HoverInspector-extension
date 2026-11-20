import React, { useState } from "react";
import { Alert, Button } from "antd";
import { browser } from "wxt/browser";

import { AUTO_SAVE_FOLDER } from "@entrypoints/core/backup/autoSave";
import { BACKUP_ACTION, BackupActionStatus, isBackupActionResult } from "@entrypoints/core/backup/messages";
import type { BackupAction, BackupActionMessage } from "@entrypoints/core/backup/messages";

interface AllowDownloadsProps {
  /** Done once the permission is granted: save now or switch auto-save on */
  action: BackupAction;
}

/** Asks once for the downloads permission (only an extension page may), then does the launcher's action */
export const AllowDownloads = ({ action }: AllowDownloadsProps) => {
  const [error, setError] = useState("");

  const allow = async () => {
    setError("");
    try {
      // Asked first, while the click still counts as a user gesture
      if (!(await browser.permissions.request({ permissions: ["downloads"] }))) {
        setError("Not allowed. Backups need to save files to your Downloads folder.");
        return;
      }
      const message: BackupActionMessage = { type: BACKUP_ACTION, action };
      const result: unknown = await browser.runtime.sendMessage(message);
      if (!isBackupActionResult(result) || result.status !== BackupActionStatus.DONE) {
        throw new Error(isBackupActionResult(result) ? result.error : "No answer from the extension");
      }
      window.close();
    } catch (allowError) {
      console.error("Failed to finish the backup action", allowError);
      setError("Something went wrong. Try again.");
    }
  };

  return (
    <>
      <h1 className="m-0 text-base font-semibold text-gray-800">Allow saving to Downloads</h1>
      <p className="m-0 mt-1 text-sm text-gray-600">
        Backups go to Downloads/{AUTO_SAVE_FOLDER}. The browser asks once.
      </p>
      {error && <Alert className="mt-3" type="error" showIcon message={error} />}
      <div className="mt-4 flex gap-2">
        <Button type="primary" onClick={allow}>
          Allow
        </Button>
        <Button onClick={() => window.close()}>Cancel</Button>
      </div>
    </>
  );
};
