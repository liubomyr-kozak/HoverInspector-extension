import React, { useEffect, useState } from "react";
import { Alert, Button } from "antd";
import { IconFolder } from "@tabler/icons-react";
import { browser } from "wxt/browser";

import { BACKUP_ACTION, BackupAction, BackupActionStatus, isBackupActionResult } from "@entrypoints/core/backup/messages";
import type { BackupActionMessage } from "@entrypoints/core/backup/messages";
import {
  folderPermission,
  loadFolderHandle,
  requestFolderPermission,
  saveFolderHandle,
} from "@entrypoints/core/backup/folderHandle";
import type { BackupFolderHandle } from "@entrypoints/core/backup/folderHandle";

interface ChooseFolderProps {
  /** Done once the folder works: save now, switch auto-save on, or nothing more */
  action: BackupAction;
}

async function sendAction(action: BackupAction): Promise<void> {
  const message: BackupActionMessage = { type: BACKUP_ACTION, action };
  const result: unknown = await browser.runtime.sendMessage(message);
  if (!isBackupActionResult(result) || result.status !== BackupActionStatus.DONE) {
    throw new Error(isBackupActionResult(result) ? result.error : "No answer from the extension");
  }
}

/**
 * Picks the folder that backups are written to, or lets the browser use the picked one again (after a restart
 * it often asks once more). Only a click on an extension page can do both. Afterwards the background saves
 * silently.
 */
export const ChooseFolder = ({ action }: ChooseFolderProps) => {
  const [known, setKnown] = useState<BackupFolderHandle | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Null while unknown; the fallback is offered only until it is allowed
  const [downloadsAllowed, setDownloadsAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    let disposed = false;
    browser.permissions
      .contains({ permissions: ["downloads"] })
      .then((allowed) => {
        if (!disposed) setDownloadsAllowed(allowed);
      })
      .catch(() => undefined);
    loadFolderHandle()
      .then(async (handle) => {
        // Only a folder that still needs the user's OK is offered for reconnecting
        if (!disposed && handle && (await folderPermission(handle)) !== "granted") setKnown(handle);
      })
      .catch((loadError) => console.error("Failed to read the backup folder", loadError))
      .finally(() => {
        if (!disposed) setLoaded(true);
      });
    return () => {
      disposed = true;
    };
  }, []);

  const finish = async () => {
    await sendAction(BackupAction.USE_FOLDER);
    if (action !== BackupAction.CHOOSE_FOLDER && action !== BackupAction.USE_FOLDER) await sendAction(action);
    window.close();
  };

  const run = async (work: () => Promise<boolean>) => {
    setError("");
    setBusy(true);
    try {
      if (await work()) await finish();
    } catch (runError) {
      // Closing the picker is not an error
      if (!(runError instanceof DOMException && runError.name === "AbortError")) {
        console.error("Failed to set up the backup folder", runError);
        setError(
          runError instanceof DOMException && runError.name === "SecurityError"
            ? "The browser does not allow this folder. Make a new folder, for example Hover Inspector, and choose it."
            : "Something went wrong. Try again.",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const pick = () =>
    run(async () => {
      const picker = window.showDirectoryPicker;
      if (!picker) throw new Error("This browser cannot choose a folder");
      const handle = await picker.call(window, { id: "hover-inspector-backup", mode: "readwrite" });
      await saveFolderHandle(handle);
      return true;
    });

  // Asked on its own click: the browser grants a permission only during a user gesture
  const allowDownloadsFallback = () => {
    browser.permissions
      .request({ permissions: ["downloads"] })
      .then(setDownloadsAllowed)
      .catch((requestError: unknown) => {
        console.error("Failed to allow the Downloads fallback", requestError);
        setError("Something went wrong. Try again.");
      });
  };

  const allowAgain = () =>
    run(async () => {
      if (!known) return false;
      if ((await requestFolderPermission(known)) === "granted") return true;
      setError("Not allowed. Backups need access to the folder.");
      return false;
    });

  return (
    <>
      <h1 className="m-0 text-base font-semibold text-gray-800">
        {known ? `Allow access to “${known.name}”` : "Choose the backup folder"}
      </h1>
      <p className="m-0 mt-1 text-sm text-gray-600">
        {known
          ? "The browser forgot that Hover Inspector may write there. One click, then backups save silently again. If it offers “Allow on every visit”, choose that: it will not ask again."
          : "Backups are saved there silently, with no further windows. Pick a folder you made for this, not Downloads or Documents itself: the browser refuses those."}
      </p>
      {error && <Alert className="mt-3" type="error" showIcon message={error} />}
      <div className="mt-4 flex flex-wrap gap-2">
        {known ? (
          <>
            <Button type="primary" loading={busy} disabled={!loaded} onClick={allowAgain}>
              Allow
            </Button>
            <Button icon={<IconFolder size={16} aria-hidden="true" />} disabled={busy} onClick={pick}>
              Choose another folder…
            </Button>
          </>
        ) : (
          <Button
            type="primary"
            icon={<IconFolder size={16} aria-hidden="true" />}
            loading={busy}
            disabled={!loaded}
            onClick={pick}
          >
            Choose folder…
          </Button>
        )}
        <Button disabled={busy} onClick={() => window.close()}>
          Cancel
        </Button>
      </div>
      {downloadsAllowed === false && (
        <div className="mt-4 border-t border-gray-200 pt-3">
          <p className="m-0 text-sm text-gray-600">
            When the browser forgets the folder again, auto-save can keep going in Downloads/hover-inspector.
          </p>
          <Button className="mt-2" size="small" disabled={busy} onClick={allowDownloadsFallback}>
            Allow saving to Downloads
          </Button>
        </div>
      )}
      {downloadsAllowed === true && known && (
        <p className="m-0 mt-4 text-xs text-gray-600">Until then, auto-save keeps saving to Downloads/hover-inspector.</p>
      )}
    </>
  );
};
