import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconCheck } from "@tabler/icons-react";
import { ActionGroup, GroupOutcome, GroupOutcomeKind } from "../types";
import { GroupContext, groupPhase, groupStatus, GroupStateKind, isGroupHere, MIN_GROUP_STEPS, nextStepIndex, StepParts, stepStates, StepState } from "../utils/pathHelper";
import { FLIP_MS } from "../hooks/useFlipList";
import { revealRowInScrollParent } from "../utils/revealRow";
import { GroupActionButtons } from "./GroupActionButtons";
import { GroupChips } from "./GroupChips";
import { GroupMoreMenu } from "./GroupMoreMenu";
import { GroupBadge, groupColor } from "./PathDots.styled";
import { STEP_ICONS } from "./stepIcons";
import { StepTimeline } from "./StepTimeline";

/** The step a status line is about: its action icon and target (the sentence is the line's accessible name) */
const StatusStep: React.FC<{ step: StepParts }> = ({ step }) => {
  const Icon = STEP_ICONS[step.icon];
  return (
    <span className="flex min-w-0 items-center gap-1" aria-hidden="true">
      <Icon size={14} className="flex-none" />
      <span className="truncate">{step.target}</span>
    </span>
  );
};

interface GroupRowProps {
  group: ActionGroup;
  /** Index of the next step the user has to do (a stopped group: the step that stopped) */
  done: number;
  /** The page the user is on */
  route: string;
  /** Index of the step that plays now, when this group is being replayed */
  playing: number | null;
  /** How the last replay of this group ended, until it runs again */
  outcome: GroupOutcome | null;
  expanded: boolean;
  /** Another group is being replayed: nothing new can start */
  blocked: boolean;
  /** The first row of the list has the filled button */
  primary: boolean;
  /** Registers the row for the sliding animation of the list */
  rowRef: (element: HTMLElement | null) => void;
  onToggleExpanded: (group: ActionGroup) => void;
  onRun: (group: ActionGroup, from: number) => void;
  onStop: () => void;
  onSave: (group: ActionGroup) => void;
  onHide: (group: ActionGroup) => void;
  onRemoveStep: (group: ActionGroup, index: number) => void;
  onGif: (group: ActionGroup) => void;
}

/**
 * One group: a button for the whole row that opens its steps, with the number, the name and the menu on the first
 * line, the status and the buttons on the second. The buttons and the menu are
 * not inside the toggle button (buttons never nest): the toggle lies under the row's content and they sit above it.
 */
export const GroupRow: React.FC<GroupRowProps> = ({ group, done, route, playing, outcome, expanded, blocked, primary, rowRef, onToggleExpanded, onRun, onStop, onSave, onHide, onRemoveStep, onGif }) => {
  // Opened by the "more" button or a right click on the row
  const [menuOpen, setMenuOpen] = useState(false);
  const context: GroupContext = { route, progress: done, playing, outcome, blocked };
  const status = groupStatus(group, context);
  const phase = groupPhase(group, context);
  const isBlocked = status.kind === GroupStateKind.BLOCKED;
  const here = isGroupHere(group, done, route);
  const color = groupColor(group.number - 1);
  const nameId = `hi-group-name-${group.number}`;
  const statusId = `hi-group-status-${group.number}`;
  const stepsId = `hi-group-steps-${group.number}`;
  // Under a blocked row everything but the hint is faded: the buttons are disabled, the hint must stay readable
  const fade = isBlocked ? "opacity-60" : "";
  const stoppedAt = outcome?.step ?? 0;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const setRootRef = useCallback(
    (element: HTMLDivElement | null) => {
      rootRef.current = element;
      rowRef(element);
    },
    [rowRef],
  );
  // The row's header must stay in view when its steps open (manually or by themselves): the dock scrolls, not the page.
  // Revealed after the expansion is laid out, and again once a slide of the list has ended (it moves the rows).
  useEffect(() => {
    if (!expanded) return;
    const reveal = () => {
      if (rootRef.current) revealRowInScrollParent(rootRef.current, primary);
    };
    const frame = window.requestAnimationFrame(reveal);
    const timer = window.setTimeout(reveal, FLIP_MS + 20);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [expanded, primary]);
  const progress = phase === GroupStateKind.STOPPED ? stoppedAt : done;
  const finished = outcome?.kind === GroupOutcomeKind.DONE && playing === null;
  const timelineStates = finished
    ? group.events.map(() => StepState.DONE)
    : stepStates(group.events.length, progress, playing).map((state, i) => (phase === GroupStateKind.STOPPED && i === stoppedAt ? StepState.STOPPED : state));
  return (
    <div
      ref={setRootRef}
      data-hi-path-row={group.id}
      data-hi-group-row={group.number}
      data-state={status.kind}
      data-expanded={expanded}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      className={`border-0 border-t border-solid border-gray-200 ${expanded ? "bg-blue-50" : ""}`}
    >
      <div className="relative">
        <button
          type="button"
          data-hi-group-toggle=""
          aria-expanded={expanded}
          aria-controls={expanded ? stepsId : undefined}
          aria-labelledby={nameId}
          aria-describedby={statusId}
          onClick={() => onToggleExpanded(group)}
          className="absolute inset-0 m-0 h-full w-full cursor-pointer border-0 bg-transparent p-0"
        />
        <div className={`pointer-events-none relative flex flex-col gap-1 px-3 py-2`}>
          <div className="flex min-h-[22px] items-center gap-2">
            <span className={`flex ${fade}`}>
              <GroupBadge aria-hidden="true" $colorIndex={group.number - 1} data-hi-group-color-index={group.number - 1}>
                {group.number}
              </GroupBadge>
            </span>
            {here && (phase === GroupStateKind.IDLE || phase === GroupStateKind.PROGRESS || phase === GroupStateKind.STOPPED) && !isBlocked && (
              <span data-hi-group-here="" className="flex-none rounded border border-solid border-blue-200 bg-blue-50 px-1.5 text-[11px] font-medium leading-[16px] text-blue-700">
                Here
              </span>
            )}
            <span id={nameId} className="min-w-0 flex-1 truncate text-[13px] font-medium text-gray-800" title={group.name} data-hi-group-name="">
              {group.name}
            </span>
            <span className="pointer-events-auto relative z-[1] flex flex-none">
              <GroupActionButtons
                group={group}
                phase={phase}
                resumeAt={phase === GroupStateKind.STOPPED ? stoppedAt : nextStepIndex(group.events.length, done)}
                blocked={blocked}
                primary={primary}
                onRun={onRun}
                onStop={onStop}
              />
            </span>
            <span className="pointer-events-auto relative z-[1] flex flex-none">
              <GroupMoreMenu group={group} open={menuOpen} onOpenChange={setMenuOpen} onSave={onSave} onGif={onGif} onHide={onHide} />
            </span>
          </div>
          <div className="flex min-h-[24px] items-center gap-2 pl-[30px]">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {phase === GroupStateKind.IDLE && !isBlocked && <GroupChips group={group} />}
              <span
                id={statusId}
                data-hi-group-status=""
                data-tone={status.tone}
                title={status.kind === GroupStateKind.STOPPED ? outcome?.reason || status.text : status.text}
                className={`flex min-w-0 items-center gap-1 text-xs ${status.tone === "danger" ? "font-medium text-red-700" : status.tone === "success" ? "font-medium text-green-700" : "text-gray-600"}`}
              >
                {status.tone === "success" && <IconCheck size={14} className="flex-none" aria-hidden="true" />}
                {status.step ? (
                  <>
                    <span className="sr-only">{status.text}</span>
                    <span className="flex-none whitespace-nowrap" aria-hidden="true">
                      {status.lead}
                    </span>
                    <StatusStep step={status.step} />
                  </>
                ) : (
                  <span className="truncate">{status.text}</span>
                )}
              </span>
            </div>
          </div>
        </div>
      </div>
      {expanded && <StepTimeline
          group={group}
          id={stepsId}
          color={color}
          states={timelineStates}
          onRemove={group.events.length > MIN_GROUP_STEPS ? (index) => onRemoveStep(group, index) : undefined}
        />}
    </div>
  );
};
