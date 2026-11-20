import { browser } from "wxt/browser";
import { RememberedValues } from "./types";

/**
 * Values the user typed into page fields, offered back when the field is focused again.
 *
 * Where they live follows the backup: with auto-save on they are in storage.local, which the backup
 * exports and restores; with it off they stay in storage.session (memory only, gone when the browser
 * closes), so nothing typed reaches the disk. The key is the same in both areas.
 */
export const REMEMBERED_VALUES_KEY = "automationLiveWatchRemembered";

/** Values kept for one field; the oldest go first */
export const VALUES_PER_FIELD = 6;
/** Fields kept in all; the least recently used go first */
export const FIELD_LIMIT = 200;
/** A longer text is a document, not a value worth offering */
export const VALUE_MAX_LENGTH = 200;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads what storage holds; anything malformed is dropped */
export function sanitizeRemembered(raw: unknown): RememberedValues {
  if (!isRecord(raw)) return {};
  const result: RememberedValues = {};
  Object.entries(raw).forEach(([key, list]) => {
    if (!Array.isArray(list)) return;
    const values = list
      .filter((item): item is string => typeof item === "string" && item !== "" && item.length <= VALUE_MAX_LENGTH)
      .slice(-VALUES_PER_FIELD);
    if (values.length) result[key] = values;
  });
  // Keep the newest fields when the store is over its limit
  const keys = Object.keys(result);
  keys.slice(0, Math.max(0, keys.length - FIELD_LIMIT)).forEach((key) => delete result[key]);
  return result;
}

/**
 * The store with `value` added to the field: the newest last, never twice, the field moved to the end
 * of the store. The input is not changed. Returns the same object when nothing would change.
 */
export function addRemembered(values: RememberedValues, fieldKey: string, value: string): RememberedValues {
  if (!fieldKey || !value.trim() || value.length > VALUE_MAX_LENGTH) return values;
  const { [fieldKey]: current = [], ...others } = values;
  const isLastField = Object.keys(values).pop() === fieldKey;
  if (isLastField && current[current.length - 1] === value) return values;
  return sanitizeRemembered({
    ...others,
    [fieldKey]: [...current.filter((item) => item !== value), value].slice(-VALUES_PER_FIELD),
  });
}

/** Newest first, without the text already in the field */
export function suggestionsFor(values: RememberedValues, fieldKey: string, current: string): string[] {
  return (values[fieldKey] ?? []).filter((value) => value !== current).reverse();
}

/** Merges two stores; `newer` wins the order. Used when the backup is turned on and session values move over. */
export function mergeRemembered(older: RememberedValues, newer: RememberedValues): RememberedValues {
  return Object.entries(newer).reduce(
    (merged, [key, list]) => list.reduce((acc, value) => addRemembered(acc, key, value), merged),
    older,
  );
}

/**
 * Reads the store. With the backup on, session values (typed while it was off) move into storage.local
 * first, so they are backed up from now on and not kept in two places.
 */
export async function loadRemembered(backupOn: boolean): Promise<RememberedValues> {
  const session = browser.storage.session;
  const fromSession = session ? sanitizeRemembered((await session.get(REMEMBERED_VALUES_KEY))[REMEMBERED_VALUES_KEY]) : {};
  if (!backupOn) return fromSession;

  const stored = await browser.storage.local.get(REMEMBERED_VALUES_KEY);
  const fromLocal = sanitizeRemembered(stored[REMEMBERED_VALUES_KEY]);
  if (!Object.keys(fromSession).length) return fromLocal;

  const merged = mergeRemembered(fromLocal, fromSession);
  await browser.storage.local.set({ [REMEMBERED_VALUES_KEY]: merged });
  await session.remove(REMEMBERED_VALUES_KEY);
  return merged;
}

/** Writes the store to the area the backup setting picks */
export async function saveRemembered(backupOn: boolean, values: RememberedValues): Promise<void> {
  const area = backupOn ? browser.storage.local : browser.storage.session;
  if (!area) return;
  await area.set({ [REMEMBERED_VALUES_KEY]: values });
}
