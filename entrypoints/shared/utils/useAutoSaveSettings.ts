import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

import { BACKUP_AUTO_SAVE_KEY, parseAutoSaveSettings } from "@entrypoints/core/backup/autoSave";
import type { AutoSaveSettings } from "@entrypoints/core/backup/autoSave";

/** Backup auto-save settings and status, kept current across tabs; null while loading */
export function useAutoSaveSettings(): AutoSaveSettings | null {
  const [settings, setSettings] = useState<AutoSaveSettings | null>(null);

  useEffect(() => {
    let disposed = false;
    browser.storage.local
      .get(BACKUP_AUTO_SAVE_KEY)
      .then((stored) => {
        if (!disposed) setSettings(parseAutoSaveSettings(stored[BACKUP_AUTO_SAVE_KEY]));
      })
      .catch((error) => console.error("Failed to read the backup auto-save setting", error));

    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === "local" && changes[BACKUP_AUTO_SAVE_KEY]) {
        setSettings(parseAutoSaveSettings(changes[BACKUP_AUTO_SAVE_KEY].newValue));
      }
    };
    browser.storage.onChanged.addListener(listener);
    return () => {
      disposed = true;
      browser.storage.onChanged.removeListener(listener);
    };
  }, []);

  return settings;
}
