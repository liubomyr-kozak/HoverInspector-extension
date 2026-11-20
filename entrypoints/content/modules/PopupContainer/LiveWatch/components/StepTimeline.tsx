import React, { useState } from "react";
import { IconBrowser, IconCheck } from "@tabler/icons-react";
import { ActionGroup } from "../types";
import { groupTimeline, StepState, stepParts, TimelineItem, TimelineItemKind } from "../utils/pathHelper";
import { STEP_ICONS } from "./stepIcons";
import { StepMoreMenu } from "./StepMoreMenu";
import { Gutter, LineHalf, Node } from "./StepTimeline.styled";

interface StepTimelineProps {
  group: ActionGroup;
  id: string;
  /** The group's colour: the done part of the line and the nodes */
  color: string;
  /** The state of each step, in order */
  states: StepState[];
  /** Takes the step at this index out of the group; left out when the group cannot lose a step */
  onRemove?: (index: number) => void;
}

/** Whether the line has reached item `at`: its step (for a caption, the step after it) is not still to do */
const reachedAt = (items: TimelineItem[], at: number, states: StepState[]): boolean => {
  const item = items[at];
  const step = item?.kind === TimelineItemKind.CAPTION ? items[at + 1] : item;
  return step?.kind === TimelineItemKind.STEP && states[step.index] !== StepState.TODO;
};

/**
 * The steps of an expanded group as a vertical timeline (like a CI pipeline or a recorder's step list): the line and
 * the nodes sit in the gutter under the group's number, each step is an action icon and its target, and a caption
 * names the page where it changes.
 */
export const StepTimeline: React.FC<StepTimelineProps> = ({ group, id, color, states, onRemove }) => {
  const items = groupTimeline(group);
  // The step whose menu is open: from its button or a right click on the step
  const [menuIndex, setMenuIndex] = useState<number | null>(null);
  return (
    <ol id={id} aria-label={`Steps of ${group.name}`} data-hi-group-timeline="" className="m-0 flex list-none flex-col p-0 px-3 pb-2">
      {items.map((item, i) => {
        const before = reachedAt(items, i, states);
        const after = reachedAt(items, i + 1, states);
        const lines = (
          <>
            {i > 0 && <LineHalf $half="top" $on={before} $color={color} aria-hidden="true" />}
            {i < items.length - 1 && <LineHalf $half="bottom" $on={after} $color={color} aria-hidden="true" />}
          </>
        );
        if (item.kind === TimelineItemKind.CAPTION) {
          return (
            <li key={`page-${i}`} data-hi-group-page={item.page} className="grid min-h-[24px] grid-cols-[22px_minmax(0,1fr)] items-center gap-x-2">
              <Gutter>{lines}</Gutter>
              <span className="flex min-w-0 items-center gap-1 px-2 text-[11px] text-gray-600" title={item.page}>
                <IconBrowser size={12} className="flex-none" aria-hidden="true" />
                <span className="truncate">on {item.page}</span>
              </span>
            </li>
          );
        }
        const state = states[item.index];
        const active = state === StepState.NEXT || state === StepState.PLAYING || state === StepState.STOPPED;
        const parts = stepParts(group.events[item.index], group.pages[item.index]);
        const StepIcon = STEP_ICONS[parts.icon];
        return (
          <li
            key={`${group.events[item.index].id}-${item.index}`}
            data-hi-group-step={item.index}
            data-state={state}
            aria-current={state === StepState.NEXT || state === StepState.PLAYING ? "step" : undefined}
            aria-label={parts.sentence}
            className="group grid min-h-[28px] grid-cols-[22px_minmax(0,1fr)] items-center gap-x-2"
            onContextMenu={
              onRemove
                ? (event) => {
                    event.preventDefault();
                    // The group's own menu opens on a right click on its row: this one is the step's
                    event.stopPropagation();
                    setMenuIndex(item.index);
                  }
                : undefined
            }
          >
            <Gutter>
              {lines}
              <Node $state={state} $color={color} aria-hidden="true">
                {state === StepState.DONE ? <IconCheck size={10} stroke={3.5} /> : state === StepState.STOPPED ? "!" : null}
              </Node>
            </Gutter>
            <span
              title={parts.sentence}
              className={`my-[2px] flex min-h-[24px] min-w-0 items-center gap-2 rounded border border-solid px-2 text-xs ${
                active ? "border-blue-300 bg-white text-gray-800" : state === StepState.DONE ? "border-transparent text-gray-600" : "border-transparent text-gray-800"
              }`}
            >
              <StepIcon size={14} className="flex-none text-gray-600" />
              <span className="min-w-0 flex-1 truncate">{parts.target}</span>
              {onRemove && (
                <StepMoreMenu
                  step={parts.sentence}
                  open={menuIndex === item.index}
                  onOpenChange={(open) => setMenuIndex(open ? item.index : null)}
                  onRemove={() => onRemove(item.index)}
                />
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
};
