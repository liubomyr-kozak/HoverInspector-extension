import { useSyncExternalStore } from "react";
import { ActionGroup } from "./types";

/**
 * What the minimized pill shows of Live Watching: the action groups and how to run them. The watch log
 * window owns the replay, so it publishes this while it is mounted (also when it is folded into the pill).
 */
export interface PillGroups {
  groups: ActionGroup[];
  /** The group a replay is playing now, if any */
  runningId: string | null;
  run: (group: ActionGroup) => void;
  stop: () => void;
}

const EMPTY: PillGroups = { groups: [], runningId: null, run: () => undefined, stop: () => undefined };

let current: PillGroups = EMPTY;
const listeners = new Set<() => void>();

export function publishPillGroups(next: PillGroups | null) {
  current = next ?? EMPTY;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePillGroups(): PillGroups {
  return useSyncExternalStore(subscribe, () => current);
}
