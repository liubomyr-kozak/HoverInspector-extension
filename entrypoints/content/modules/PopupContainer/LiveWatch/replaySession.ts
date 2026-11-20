import { browser } from "wxt/browser";
import { ScenarioStep, StepType } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/types";
import { GroupOutcomeKind } from "./types";

/**
 * Replay of log rows ("Play" in the watch log). Unlike a scenario run there is no scenario and no history
 * entry; only the steps and how far the replay got are kept, so that a step which opens another page lets
 * the replay go on there (the content script of the new page picks it up).
 */
export const LIVE_WATCH_REPLAY_KEY = "automationLiveWatchReplay";

/** A replay not moved forward for this long was abandoned (the tab was closed, the browser crashed) */
export const REPLAY_MAX_AGE_MS = 30 * 1000;

/** The action group a replay plays, kept with it so the next page still knows which group is running */
export interface ReplayGroup {
  id: string;
  /** Where a page change was put in before the group's steps (null: none), see playedStepIndex */
  insertAt: number | null;
}

export interface ReplaySession {
  id: string;
  steps: ScenarioStep[];
  /** The step to do next */
  index: number;
  /** The tab that plays; another tab never picks the replay up */
  tabId: number | null;
  updatedAt: number;
  /** The step at `index` was started and may have left the page: on the next page it counts as done */
  started: boolean;
  /** The log row each step comes from, to show the progress in the list */
  rowIds: string[];
  group?: ReplayGroup;
}

/**
 * A replay that starts at step `startIndex` (a path is followed from the middle: "Continue from here").
 * The index is kept inside the steps, so a stale or wrong value never skips the whole replay.
 */
export function newReplaySession(
  id: string,
  steps: ScenarioStep[],
  rowIds: string[],
  tabId: number | null,
  startIndex = 0,
  now = Date.now(),
  group?: ReplayGroup,
): ReplaySession {
  const index = Math.min(Math.max(0, Math.floor(startIndex) || 0), Math.max(0, steps.length - 1));
  return { id, steps, rowIds, index, tabId, updatedAt: now, started: false, ...(group ? { group } : {}) };
}

const STEP_TYPES = Object.values(StepType) as string[];

function sanitizeStep(raw: unknown): ScenarioStep | null {
  if (!raw || typeof raw !== "object") return null;
  const step = raw as Record<string, unknown>;
  if (typeof step.type !== "string" || !STEP_TYPES.includes(step.type)) return null;
  const clean: ScenarioStep = { type: step.type as StepType };
  if (typeof step.xpath === "string") clean.xpath = step.xpath;
  if (Array.isArray(step.alternativeXpaths)) clean.alternativeXpaths = step.alternativeXpaths.filter((x): x is string => typeof x === "string");
  if (typeof step.value === "string") clean.value = step.value;
  if (typeof step.enableNavigation === "boolean") clean.enableNavigation = step.enableNavigation;
  return clean;
}

export function sanitizeReplay(raw: unknown): ReplaySession | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== "string" || !Array.isArray(value.steps) || typeof value.index !== "number" || typeof value.updatedAt !== "number") {
    return null;
  }
  const steps = value.steps.map(sanitizeStep);
  if (steps.some((step) => step === null)) return null;
  const group = value.group as Record<string, unknown> | undefined;
  const validGroup = !!group && typeof group.id === "string" && (group.insertAt === null || typeof group.insertAt === "number");
  return {
    id: value.id,
    ...(validGroup ? { group: { id: group.id as string, insertAt: group.insertAt as number | null } } : {}),
    steps: steps as ScenarioStep[],
    index: Math.max(0, Math.floor(value.index)),
    tabId: typeof value.tabId === "number" ? value.tabId : null,
    updatedAt: value.updatedAt,
    started: value.started === true,
    rowIds: Array.isArray(value.rowIds) ? value.rowIds.filter((id): id is string => typeof id === "string") : [],
  };
}

/** Whether the replay still has steps to do and was moved forward lately (the last step may have just opened this page) */
export function isReplayFresh(session: ReplaySession | null, now = Date.now()): session is ReplaySession {
  if (!session) return false;
  const next = session.started ? session.index + 1 : session.index;
  return next < session.steps.length && now - session.updatedAt <= REPLAY_MAX_AGE_MS;
}

/** Whether a replay plays in this tab now (a tab whose id is unknown counts as that tab) */
export function isReplayingIn(session: ReplaySession | null, tabId: number | null, now = Date.now()): boolean {
  return isReplayFresh(session, now) && (session.tabId === null || tabId === null || session.tabId === tabId);
}

/** Whether this page was opened by a step of the replay (also its last step, which leaves nothing to do) */
export function isReplayLanding(session: ReplaySession | null, tabId: number | null, now = Date.now()): boolean {
  if (!session || now - session.updatedAt > REPLAY_MAX_AGE_MS) return false;
  if (session.tabId !== null && tabId !== null && session.tabId !== tabId) return false;
  return session.started || isReplayFresh(session, now);
}

/**
 * Where a replay goes on after a page load in `tabId`: null when it is not this tab's, finished or stale.
 * A step that was started before the page changed is done (it most likely opened this page).
 */
export function resumeIndex(session: ReplaySession | null, tabId: number | null, now = Date.now()): number | null {
  if (!isReplayFresh(session, now)) return null;
  if (session.tabId !== null && tabId !== null && session.tabId !== tabId) return null;
  return session.started ? session.index + 1 : session.index;
}

const local = () => browser?.storage?.local;

export async function loadReplay(): Promise<ReplaySession | null> {
  try {
    const stored = await local()?.get(LIVE_WATCH_REPLAY_KEY);
    return sanitizeReplay(stored?.[LIVE_WATCH_REPLAY_KEY]);
  } catch {
    return null;
  }
}

export function saveReplay(session: ReplaySession): Promise<void> {
  return (local()?.set({ [LIVE_WATCH_REPLAY_KEY]: session }) ?? Promise.resolve()).catch(() => undefined);
}

export function clearReplay(): Promise<void> {
  return (local()?.remove(LIVE_WATCH_REPLAY_KEY) ?? Promise.resolve()).catch(() => undefined);
}

// ---- how the last replay of a group ended

export const LIVE_WATCH_OUTCOME_KEY = "automationLiveWatchOutcome";

/** "Done" or "Stopped" stays on the group's row this long, or until that group is run again */
export const OUTCOME_MAX_AGE_MS = 30 * 60 * 1000;

/** At most this many groups keep an outcome: the oldest are dropped first */
const OUTCOME_LIMIT = 16;

/** The end of a group's replay, kept in storage: the page the last step opened is a new page with no memory of it */
export interface StoredOutcome {
  groupId: string;
  outcome: GroupOutcomeKind;
  /** Stopped: the index of the step that did not work */
  step?: number;
  /** Stopped: why it did not work */
  reason?: string;
  finishedAt: number;
}

export function sanitizeOutcome(raw: unknown): StoredOutcome | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const kinds: string[] = [GroupOutcomeKind.DONE, GroupOutcomeKind.STOPPED];
  if (typeof value.groupId !== "string" || typeof value.outcome !== "string" || !kinds.includes(value.outcome)) return null;
  if (typeof value.finishedAt !== "number" || !Number.isFinite(value.finishedAt)) return null;
  return {
    groupId: value.groupId,
    outcome: value.outcome as GroupOutcomeKind,
    ...(typeof value.step === "number" ? { step: value.step } : {}),
    ...(typeof value.reason === "string" ? { reason: value.reason } : {}),
    finishedAt: value.finishedAt,
  };
}

/** Whether the outcome is still shown: not older than OUTCOME_MAX_AGE_MS. Actions of the user do not clear it. */
export function isOutcomeActive(outcome: StoredOutcome | null, now = Date.now()): outcome is StoredOutcome {
  return !!outcome && now - outcome.finishedAt <= OUTCOME_MAX_AGE_MS;
}

/** The outcomes read back from storage: a list, or the single outcome an older version kept; the expired and malformed ones are dropped */
export function sanitizeOutcomes(raw: unknown, now = Date.now()): StoredOutcome[] {
  const list = Array.isArray(raw) ? raw : raw === undefined || raw === null ? [] : [raw];
  const kept = new Map<string, StoredOutcome>();
  list.forEach((item) => {
    const outcome = sanitizeOutcome(item);
    if (isOutcomeActive(outcome, now)) kept.set(outcome.groupId, outcome);
  });
  return [...kept.values()].slice(-OUTCOME_LIMIT);
}

/** The list with this group's outcome replaced (or added); the others stay until they expire or their group runs again */
export function withOutcome(list: StoredOutcome[], outcome: StoredOutcome, now = Date.now()): StoredOutcome[] {
  return [...list.filter((item) => item.groupId !== outcome.groupId && isOutcomeActive(item, now)), outcome].slice(-OUTCOME_LIMIT);
}

/** The list without this group's outcome: the user runs the group again */
export const withoutOutcome = (list: StoredOutcome[], groupId: string): StoredOutcome[] => list.filter((item) => item.groupId !== groupId);

export async function loadOutcomes(now = Date.now()): Promise<StoredOutcome[]> {
  try {
    const stored = await local()?.get(LIVE_WATCH_OUTCOME_KEY);
    return sanitizeOutcomes(stored?.[LIVE_WATCH_OUTCOME_KEY], now);
  } catch {
    return [];
  }
}

export function saveOutcomes(outcomes: StoredOutcome[]): Promise<void> {
  return (local()?.set({ [LIVE_WATCH_OUTCOME_KEY]: outcomes }) ?? Promise.resolve()).catch(() => undefined);
}
