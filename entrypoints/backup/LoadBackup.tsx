import React, { useRef, useState } from "react";
import { Alert, Button } from "antd";
import { IconUpload } from "@tabler/icons-react";
import { browser } from "wxt/browser";

import { MAX_BACKUP_BYTES, parseBackup } from "@entrypoints/core/backup/backupFile";
import type { BackupFile } from "@entrypoints/core/backup/types";

/**
 * Loads a backup file into the extension. Items from the file are added or replace those with the same id;
 * nothing else is deleted. The extension restarts afterwards, so no open view writes its old state back.
 */
export const LoadBackup = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const choose = async (file: File | undefined) => {
    setError("");
    setBackup(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setError("The file is too large to be a Hover Inspector backup.");
      return;
    }
    try {
      const result = parseBackup(await file.text());
      if (result.ok) setBackup(result.backup);
      else setError(result.error);
    } catch (readError) {
      console.error("Failed to read the backup file", readError);
      setError("Could not read the file.");
    }
  };

  const load = async () => {
    if (!backup) return;
    setBusy(true);
    try {
      await browser.storage.local.set(backup.data);
      // Background slices and open panels keep the old state in memory and would write it back later
      browser.runtime.reload();
    } catch (loadError) {
      console.error("Failed to load the backup", loadError);
      setError("Loading failed. Try again.");
      setBusy(false);
    }
  };

  const count = backup ? Object.keys(backup.data).length : 0;
  const created = backup?.createdAt ? new Date(backup.createdAt).toLocaleString() : "";

  return (
    <>
      <h1 className="m-0 text-base font-semibold text-gray-800">Load a backup</h1>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => choose(event.target.files?.[0])}
      />
      <Button className="mt-3" icon={<IconUpload size={16} aria-hidden="true" />} onClick={() => inputRef.current?.click()}>
        {backup ? "Choose another file…" : "Choose a file…"}
      </Button>

      {error && <Alert className="mt-3" type="error" showIcon message={error} />}

      {backup && (
        <>
          <p className="m-0 mt-3 text-sm text-gray-800">
            {count} {count === 1 ? "item" : "items"}
            {created && <span className="text-gray-600"> · saved {created}</span>}
          </p>
          <p className="m-0 mt-1 text-xs text-gray-600">
            Scenarios from the file run on web pages: load only your own backups. Hover Inspector restarts; reload open
            pages afterwards.
          </p>
          <div className="mt-4 flex gap-2">
            <Button type="primary" loading={busy} disabled={count === 0} onClick={load}>
              Load
            </Button>
            <Button disabled={busy} onClick={() => window.close()}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </>
  );
};
