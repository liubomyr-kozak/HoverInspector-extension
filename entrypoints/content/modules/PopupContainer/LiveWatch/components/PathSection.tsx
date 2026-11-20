import React, { useRef } from "react";
import { IconArrowsMaximize, IconArrowsMinimize } from "@tabler/icons-react";
import { IconButton } from "@entrypoints/shared/components/IconButton";
import { ActionGroup, GroupOutcome } from "../types";
import { useFlipList } from "../hooks/useFlipList";
import { groupRelevance, Relevance } from "../utils/pathHelper";
import { GroupRow } from "./GroupRow";
import { RepeatsHeader, RepeatsSection } from "./RepeatsStrip.styled";

/** The group being replayed and the index of its step that plays now */
export interface RunningGroup {
  id: string;
  step: number;
}

interface PathSectionProps {
  /** Every group, the one that fits the user best first (see rankGroups) */
  groups: ActionGroup[];
  /** The page the user is on */
  route: string;
  /** Index of the next step the user has to do in each group, by group id */
  progress: ReadonlyMap<string, number>;
  running: RunningGroup | null;
  /** How the last replay of each group ended, by group id: shown until that group runs again */
  outcomes: ReadonlyMap<string, GroupOutcome>;
  /** The groups whose steps are open (see useGroupExpansion, owned by the log panel that sizes the dock) */
  expandedIds: ReadonlySet<string>;
  onToggleExpanded: (group: ActionGroup) => void;
  onRun: (group: ActionGroup, from: number) => void;
  onStop: () => void;
  onSave: (group: ActionGroup) => void;
  onHide: (group: ActionGroup) => void;
  /** Takes the step at this index of the group's list out of it */
  onRemoveStep: (group: ActionGroup, index: number) => void;
  /** Plays the group and records it as a GIF, without saving a scenario */
  onGif: (group: ActionGroup) => void;
  /** The groups take the whole panel (the log is hidden) */
  full: boolean;
  onToggleFull: () => void;
}

/**
 * The journeys the user keeps repeating on this site as one flat list, the best fit for the page first. A row says
 * for itself whether it fits ("Here" or "Starts on <page>"); every row shows and works the same. The groups that have
 * nothing to do with this page come last, after a plain "Not related to this page" label. Rows are closed until the user opens their steps. Rows slide to their new place as the user moves between pages.
 */
export const PathSection: React.FC<PathSectionProps> = ({
  groups,
  route,
  progress,
  running,
  outcomes,
  expandedIds,
  onToggleExpanded,
  onRun,
  onStop,
  onSave,
  onHide,
  onRemoveStep,
  onGif,
  full,
  onToggleFull,
}) => {
  const rowRef = useFlipList(groups.map((group) => group.id).join(","));
  const listRef = useRef<HTMLDivElement>(null);
  // rankGroups puts the groups with low relevance last, so they form one block; a group being replayed is never put there
  const firstUnrelated = groups.findIndex(
    (group) => running?.id !== group.id && groupRelevance(group, { route, progress: progress.get(group.id) ?? 0 }) === Relevance.LOW,
  );

  // Arrow keys walk the rows' buttons (the list is not a menu: every row is also a tab stop)
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const toggles = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-hi-group-toggle]") ?? []);
    const at = toggles.indexOf(event.target as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    toggles[Math.max(0, Math.min(toggles.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
  };

  return (
    <RepeatsSection aria-label="Action groups" data-hi-groups="">
      <RepeatsHeader>
        <span>Action groups</span>
        {groups.length > 0 && <span className="tabular-nums">{groups.length}</span>}
        {groups.length > 0 && (
          <span className="ml-auto flex">
            <IconButton label={full ? "Show the log again" : "Show the groups on the whole panel"} size={24} active={full} onClick={onToggleFull}>
              {full ? <IconArrowsMinimize size={16} aria-hidden="true" /> : <IconArrowsMaximize size={16} aria-hidden="true" />}
            </IconButton>
          </span>
        )}
      </RepeatsHeader>
      {groups.length === 0 ? (
        <p data-hi-groups-empty="" className="m-0 px-3 pb-3 pt-1 text-xs text-gray-600">
          Repeat a flow twice and it shows up here.
        </p>
      ) : (
        <div ref={listRef} onKeyDown={onKeyDown}>
          {groups.map((group, index) => (
            <React.Fragment key={group.id}>
              {index === firstUnrelated && (
                <div data-hi-groups-unrelated="" className="border-0 border-t border-solid border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-600">
                  Not related to this page
                </div>
              )}
              <GroupRow
                group={group}
                done={progress.get(group.id) ?? 0}
                route={route}
                playing={running?.id === group.id ? running.step : null}
                outcome={outcomes.get(group.id) ?? null}
                expanded={expandedIds.has(group.id)}
                blocked={running !== null && running.id !== group.id}
                primary={index === 0}
                rowRef={rowRef(group.id)}
                onToggleExpanded={onToggleExpanded}
                onRun={onRun}
                onStop={onStop}
                onSave={onSave}
                onHide={onHide}
                onRemoveStep={onRemoveStep}
                onGif={onGif}
              />
            </React.Fragment>
          ))}
        </div>
      )}
    </RepeatsSection>
  );
};
