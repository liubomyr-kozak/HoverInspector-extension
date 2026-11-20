import { BACKUP_GROUPS, classifyKey } from "./backupKeys";
import { BackupGroup } from "./types";
import type { BackupFile, BackupParseResult } from "./types";

export const BACKUP_FORMAT = "hover-inspector-backup";
export const BACKUP_VERSION = 1;
/** Larger files are refused before they are read: snapshots are big, but not this big */
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Builds the export file from all of browser.storage.local, keeping only the keys of the chosen groups
 *
 * @param items - The result of browser.storage.local.get(null)
 */
export function buildBackup(
  items: Record<string, unknown>,
  groups: readonly BackupGroup[],
  meta: { createdAt: string; extensionVersion: string },
): BackupFile {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(items)) {
    const group = classifyKey(key);
    if (group && groups.includes(group) && value !== undefined && value !== null) data[key] = value;
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: meta.createdAt,
    extensionVersion: meta.extensionVersion,
    groups: BACKUP_GROUPS.filter((group) => groups.includes(group)),
    data,
  };
}

/**
 * Reads an import file. Everything in it is untrusted: the shape is checked, and only keys on the backup
 * allowlist that belong to a group the file declares are kept. The others are returned as skipped.
 */
export function parseBackup(text: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file is not valid JSON." };
  }
  if (!isRecord(parsed) || parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: "This is not a Hover Inspector backup file." };
  }
  if (typeof parsed.version !== "number" || !Number.isInteger(parsed.version) || parsed.version < 1) {
    return { ok: false, error: "The backup file has no valid version." };
  }
  if (parsed.version > BACKUP_VERSION) {
    return { ok: false, error: "The backup was made by a newer Hover Inspector. Update the extension first." };
  }
  const rawGroups: unknown = parsed.groups;
  if (!Array.isArray(rawGroups) || !isRecord(parsed.data)) {
    return { ok: false, error: "The backup file is damaged: its groups or data are missing." };
  }

  // Unknown group names (from a later version) are dropped, and so are their keys
  const groups = BACKUP_GROUPS.filter((group) => rawGroups.includes(group));
  const data: Record<string, unknown> = {};
  const skippedKeys: string[] = [];
  for (const [key, value] of Object.entries(parsed.data)) {
    const group = classifyKey(key);
    if (!group || !groups.includes(group) || value === null || value === undefined) {
      skippedKeys.push(key);
    } else {
      data[key] = value;
    }
  }

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: parsed.version,
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
      extensionVersion: typeof parsed.extensionVersion === "string" ? parsed.extensionVersion : "",
      groups,
      data,
    },
    skippedKeys,
  };
}

/** File name of a manual save, e.g. hover-inspector-backup-2026-11-20.json */
export function backupFileName(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `hover-inspector-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
