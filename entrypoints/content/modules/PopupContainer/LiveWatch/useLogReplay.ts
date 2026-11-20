import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "react-redux";
import { ScenarioStep, StepType } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/types";
import { getCurrentTabId, isPageUnloading } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/executionSession";
import {
  clearReplay,
  isOutcomeActive,
  isReplayLanding,
  loadOutcomes,
  loadReplay,
  newReplaySession,
  ReplayGroup,
  ReplaySession,
  resumeIndex,
  saveOutcomes,
  saveReplay,
  StoredOutcome,
  withOutcome,
  withoutOutcome,
} from "./replaySession";
import { GroupOutcomeKind } from "./types";
import { playedStepIndex } from "./utils/pathHelper";
import { playStep } from "./utils/playStep";

/** Where the replay of log rows is */
export enum ReplayPhase {
  PLAYING = "playing",
  /** A typing step has no text (a password field, or text typed before the browser was restarted) */
  WAITING_VALUE = "waitingValue",
  FAILED = "failed",
  DONE = "done",
}

export interface LogReplayState {
  steps: ScenarioStep[];
  rowIds: string[];
  index: number;
  phase: ReplayPhase;
  error?: string;
  /** The action group being played, when it is one */
  group?: ReplayGroup;
}

/** Pause between steps, so the page can react and the user can follow */
const STEP_PAUSE_MS = 300;
/** A page the replay continues on gets this long to settle before the next step */
const RESUME_DELAY_MS = 400;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const newReplayId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Plays log rows on the page, one step after another, without a scenario or a history entry. A step that
 * opens another page (a link, a submit) is done there: the replay is kept in storage and the panel of the
 * next page continues it (see replaySession.ts).
 */
export function useLogReplay() {
  const store = useStore();
  const [state, setState] = useState<LogReplayState | null>(null);
  // How the last replay of each group ended; it outlives page loads and stays until the group runs again (see replaySession.ts)
  const [outcomes, setOutcomes] = useState<StoredOutcome[]>([]);
  const outcomesRef = useRef<StoredOutcome[]>([]);
  const sessionRef = useRef<ReplaySession | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  // Bumped by stop/start: a loop that sees another generation ends quietly
  const generationRef = useRef(0);

  const persist = useCallback((change: Partial<ReplaySession>) => {
    if (!sessionRef.current) return Promise.resolve();
    sessionRef.current = { ...sessionRef.current, ...change, updatedAt: Date.now() };
    return saveReplay(sessionRef.current);
  }, []);

  const updateOutcomes = useCallback((next: StoredOutcome[]) => {
    outcomesRef.current = next;
    setOutcomes(next);
    return saveOutcomes(next);
  }, []);

  const finish = useCallback(
    (group: ReplayGroup | undefined, kind: GroupOutcomeKind, index = 0, reason?: string) => {
      if (!group) return;
      const stored: StoredOutcome = {
        groupId: group.id,
        outcome: kind,
        ...(kind === GroupOutcomeKind.STOPPED ? { step: playedStepIndex(index, group.insertAt), reason } : {}),
        finishedAt: Date.now(),
      };
      return updateOutcomes(withOutcome(outcomesRef.current, stored));
    },
    [updateOutcomes],
  );

  /** The user runs this group again: its last outcome is old news */
  const forgetOutcome = useCallback(
    (groupId: string | undefined) => {
      if (!groupId || !outcomesRef.current.some((item) => item.groupId === groupId)) return;
      updateOutcomes(withoutOutcome(outcomesRef.current, groupId));
    },
    [updateOutcomes],
  );

  const runFrom = useCallback(
    async (from: number, generation: number) => {
      const session = sessionRef.current;
      if (!session) return;
      const { steps, rowIds, group } = session;
      forgetOutcome(group?.id);
      for (let index = from; index < steps.length; index++) {
        if (generation !== generationRef.current) return;
        const step = steps[index];
        if (step.type === StepType.INPUT && step.value === undefined) {
          setState({ steps, rowIds, index, phase: ReplayPhase.WAITING_VALUE, group });
          await persist({ index, started: false });
          return;
        }
        setState({ steps, rowIds, index, phase: ReplayPhase.PLAYING, group });
        // Saved before the step runs: if it leaves the page, the next page knows it was done
        await persist({ index, started: true });
        try {
          const { done, cancel } = playStep(store, step);
          cancelRef.current = cancel;
          await done;
        } catch (error) {
          if (isPageUnloading() || generation !== generationRef.current) return;
          const message = error instanceof Error ? error.message : String(error);
          setState({ steps, rowIds, index, phase: ReplayPhase.FAILED, error: message, group });
          finish(group, GroupOutcomeKind.STOPPED, index, message || "The element was not found.");
          await persist({ index, started: false });
          return;
        } finally {
          cancelRef.current = null;
        }
        if (isPageUnloading()) return;
        await wait(STEP_PAUSE_MS);
        // A click may start the navigation a moment later: then the next page goes on
        if (isPageUnloading()) return;
        await persist({ index: index + 1, started: false });
      }
      if (generation !== generationRef.current) return;
      sessionRef.current = null;
      await clearReplay();
      finish(group, GroupOutcomeKind.DONE);
      setState({ steps, rowIds, index: steps.length, phase: ReplayPhase.DONE, group });
    },
    [store, persist, finish, forgetOutcome],
  );

  const stop = useCallback(() => {
    generationRef.current++;
    cancelRef.current?.();
    cancelRef.current = null;
    sessionRef.current = null;
    setState(null);
    clearReplay();
  }, []);

  const play = useCallback(
    /** Plays the steps from `startIndex` (0: the first one) */
    async (steps: ScenarioStep[], rowIds: string[], startIndex = 0, group?: ReplayGroup) => {
      if (!steps.length) return;
      const generation = ++generationRef.current;
      cancelRef.current?.();
      const tabId = await getCurrentTabId();
      const session = newReplaySession(newReplayId(), steps, rowIds, tabId, startIndex, Date.now(), group);
      sessionRef.current = session;
      await saveReplay(session);
      runFrom(session.index, generation);
    },
    [runFrom],
  );

  /** Does the current typing step with this text, then goes on */
  const provideValue = useCallback(
    (value: string) => {
      const session = sessionRef.current;
      if (!session || !state) return;
      const steps = session.steps.map((step, i) => (i === state.index ? { ...step, value } : step));
      sessionRef.current = { ...session, steps };
      runFrom(state.index, generationRef.current);
    },
    [state, runFrom],
  );

  const retry = useCallback(() => {
    if (state && sessionRef.current) runFrom(state.index, generationRef.current);
  }, [state, runFrom]);

  const skip = useCallback(() => {
    if (state && sessionRef.current) runFrom(state.index + 1, generationRef.current);
  }, [state, runFrom]);

  const dismiss = useCallback(() => setState(null), []);

  // A replay that a step of the previous page started goes on here
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [session, tabId, kept] = await Promise.all([loadReplay(), getCurrentTabId(), loadOutcomes()]);
      if (cancelled) return;
      // The end of a replay on an earlier page: its group still shows how it ended
      if (kept.length) {
        // Another page of the replay may have ended a group since this page loaded: merge, never overwrite
        outcomesRef.current = kept.reduce((list, item) => withOutcome(list, item), outcomesRef.current);
        setOutcomes(outcomesRef.current);
      }
      const index = resumeIndex(session, tabId);
      if (!session) return;
      if (index === null) {
        // The last step opened this page (the group is done) or the replay was abandoned: nothing is left to do
        if (session.tabId === null || tabId === null || session.tabId === tabId) {
          clearReplay();
          if (session.group && isReplayLanding(session, tabId)) finish(session.group, GroupOutcomeKind.DONE);
        }
        return;
      }
      sessionRef.current = session;
      const generation = ++generationRef.current;
      setState({ steps: session.steps, rowIds: session.rowIds, index, phase: ReplayPhase.PLAYING, group: session.group });
      await persist({ index, started: false });
      await wait(RESUME_DELAY_MS);
      if (!cancelled) runFrom(index, generation);
    })();
    return () => {
      cancelled = true;
    };
  }, [persist, runFrom, finish]);

  // An outcome nobody ran again is dropped when it expires
  useEffect(() => {
    if (!outcomes.length) return;
    const timer = window.setInterval(() => {
      const live = outcomesRef.current.filter((item) => isOutcomeActive(item));
      if (live.length !== outcomesRef.current.length) updateOutcomes(live);
    }, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [outcomes.length, updateOutcomes]);

  // Never leave a step running after the panel closes
  useEffect(() => () => cancelRef.current?.(), []);

  return { replay: state, outcomes, play, stop, provideValue, retry, skip, dismiss };
}
