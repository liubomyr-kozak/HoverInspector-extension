import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Popover } from "antd";
import HighlightOverlayManager from "@entrypoints/shared/components/HighlightOverlay/HighlightOverlayManager";
import { ZINDEX_INSPECTOR_ELEMENT_TOOLTIP } from "@entrypoints/shared/constant/zIndex";
import { shadowBody } from "@entrypoints/shared/utils/shadowBody";
import { usePopoverFocus } from "@entrypoints/shared/utils/usePopoverFocus";
import { ActionGroup } from "../types";
import { elementLabel, findElementByXPaths } from "../utils/dom";
import { DOT_SIZE, DotAnchor, GroupStateKind, isInProgress, markerStatus, nextStepIndex, placeDots } from "../utils/pathHelper";
import { routeOf } from "../utils/routes";
import { GroupActionButtons } from "./GroupActionButtons";
import { GroupChips } from "./GroupChips";
import { GroupBadge, Layer, StackBadge, StackButton } from "./PathDots.styled";

interface PathDotsProps {
  /** The groups of the panel; each is marked where its next step is, when that is on this page */
  groups: ActionGroup[];
  /** The route of the page the tab is on: only a next step done on it gets a marker */
  route: string;
  /** Index of the next step of each group, by group id */
  progress: ReadonlyMap<string, number>;
  /** Watching is paused, or a replay runs: the page is left alone */
  hidden: boolean;
  /** The id of the group being replayed, if any */
  runningId: string | null;
  onRun: (group: ActionGroup, from: number) => void;
  onStop: () => void;
}

interface Marker {
  groupId: string;
  index: number;
  /** The event the marker was measured for: a position is only valid for the group that still has it at `index` */
  eventId: string;
  /** Markers of one element share its rectangle and form one stack */
  stackKey: string;
  x: number;
  y: number;
}

/** Re-measures now and then: the page may move elements without scrolling (animations, late content) */
const REMEASURE_MS = 500;
const RADIUS = DOT_SIZE / 2;

const isShown = (element: Element, rect: DOMRect) =>
  element.isConnected &&
  rect.width > 0 &&
  rect.height > 0 &&
  rect.bottom >= 0 &&
  rect.right >= 0 &&
  rect.top <= window.innerHeight &&
  rect.left <= window.innerWidth &&
  element.checkVisibility?.({ checkVisibilityCSS: true }) !== false;

interface GroupStackProps {
  markers: Marker[];
  groups: ReadonlyMap<string, ActionGroup>;
  progress: ReadonlyMap<string, number>;
  runningId: string | null;
  onRun: (group: ActionGroup, from: number) => void;
  onStop: () => void;
}

/** The overlapping numbers of the groups that continue at one element, and the menu that lists them */
const GroupStack: React.FC<GroupStackProps> = ({ markers, groups, progress, runningId, onRun, onStop }) => {
  const [open, setOpen] = useState(false);
  const focus = usePopoverFocus(open, setOpen);
  const items = markers.flatMap((marker) => {
    const group = groups.get(marker.groupId);
    return group ? [{ marker, group, done: progress.get(group.id) ?? 0 }] : [];
  });
  const left = Math.min(...markers.map((marker) => marker.x)) - RADIUS;
  const top = Math.min(...markers.map((marker) => marker.y)) - RADIUS;
  const width = Math.max(...markers.map((marker) => marker.x)) + RADIUS - left;
  const height = Math.max(...markers.map((marker) => marker.y)) + RADIUS - top;

  const content = (
    <div
      ref={focus.contentRef}
      onBlur={focus.onContentBlur}
      role="dialog"
      aria-label="Action groups that continue here"
      data-hi-group-menu=""
      className="flex w-[300px] max-w-full flex-col text-gray-800"
    >
      {items.map(({ group, done }, i) => {
        return (
          <div
            key={group.id}
            data-hi-group-row={group.number}
            className={`flex flex-col gap-1 py-2 ${i > 0 ? "border-0 border-t border-solid border-gray-200" : ""}`}
          >
            <div className="flex items-center gap-2">
              <GroupBadge aria-hidden="true" $colorIndex={group.number - 1} data-hi-group-color-index={group.number - 1}>
                {group.number}
              </GroupBadge>
              <div className="min-w-0 flex-1 truncate text-xs font-bold" title={group.name} data-hi-group-name="">
                {group.name}
              </div>
            </div>
            <div className="flex items-center gap-2 pl-[30px]" title={markerStatus(group, done)}>
              <div className="min-w-0 flex-1">
                <GroupChips group={group} />
              </div>
              <GroupActionButtons
                group={group}
                phase={group.id === runningId ? GroupStateKind.RUNNING : isInProgress(group.events.length, done) ? GroupStateKind.PROGRESS : GroupStateKind.IDLE}
                resumeAt={nextStepIndex(group.events.length, done)}
                blocked={runningId !== null && group.id !== runningId}
                onRun={(target, from) => {
                  setOpen(false);
                  onRun(target, from);
                }}
                onStop={onStop}
              />
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <Popover
      content={content}
      trigger="hover"
      placement="bottomLeft"
      open={open}
      onOpenChange={setOpen}
      mouseLeaveDelay={0.2}
      getPopupContainer={shadowBody}
      zIndex={ZINDEX_INSPECTOR_ELEMENT_TOOLTIP}
    >
      <StackButton
        ref={focus.triggerRef as React.Ref<HTMLButtonElement>}
        type="button"
        data-hi-group-stack=""
        aria-label={`Action groups ${items.map(({ group }) => group.number).join(", ")} continue here`}
        aria-haspopup="dialog"
        aria-expanded={open}
        style={{ left, top, width, height }}
        onClick={() => setOpen(true)}
      >
        {items.map(({ marker, group }) => (
          <StackBadge
            key={group.id}
            data-hi-group={group.number}
            data-hi-group-color-index={group.number - 1}
            $colorIndex={group.number - 1}
            style={{ left: marker.x - RADIUS - left, top: marker.y - RADIUS - top, zIndex: 10 - group.number }}
          >
            {group.number}
          </StackBadge>
        ))}
      </StackButton>
    </Popover>
  );
};

/**
 * One marker per group on the page, at the element of the step the user does next in it. Markers of the same
 * element overlap in one stack. They are drawn inside the shadow root (the capture ignores clicks on the
 * extension's own UI) and follow their elements on scroll, resize and a slow timer; all are measured in one pass.
 */
export const PathDots: React.FC<PathDotsProps> = ({ groups, route, progress, hidden, runningId, onRun, onStop }) => {
  const [measured, setMeasured] = useState<Marker[]>([]);
  const byId = useMemo(() => new Map(groups.map((group) => [group.id, group])), [groups]);
  const lastKeyRef = useRef("");

  const publish = useCallback((next: Marker[]) => {
    const key = next.map((marker) => `${marker.groupId}:${marker.index}:${marker.eventId}:${marker.stackKey}:${marker.x}:${marker.y}`).join("|");
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    setMeasured(next);
  }, []);

  useEffect(() => {
    if (hidden) {
      publish([]);
      return;
    }
    const targets = groups.flatMap((group) => {
      const index = nextStepIndex(group.events.length, progress.get(group.id) ?? 0);
      const event = group.events[index];
      // A step recorded on another page still gets its badge when the same element (same name) is on this page too
      return event ? [{ groupId: group.id, index, event, offRoute: routeOf(event.url) !== route }] : [];
    });
    // Scrolling re-reads the rectangles of the elements found last time; the timer looks them up again
    let elements = new Map<string, Element>();
    let frame = 0;

    const measure = (lookUp: boolean) => {
      frame = 0;
      // Picking an element on the page: the markers would be in the way
      if (HighlightOverlayManager.getInstance().isSelectionActive()) {
        publish([]);
        return;
      }
      const anchors: DotAnchor[] = [];
      const meta = new Map<string, Omit<Marker, "x" | "y">>();
      const found = new Map<string, Element>();
      for (const { groupId, index, event, offRoute } of targets) {
        let element = lookUp ? null : (elements.get(groupId) ?? null);
        if (!element?.isConnected) element = findElementByXPaths(event.xpath, event.alternativeXpaths);
        if (!element) continue;
        // Another page can have an unrelated element at the same locator: only the one with the recorded name counts
        if (offRoute && !event.label.trim()) continue;
        if (offRoute && elementLabel(element) !== event.label) continue;
        const rect = element.getBoundingClientRect();
        if (!isShown(element, rect)) continue;
        found.set(groupId, element);
        anchors.push({ key: groupId, rect });
        meta.set(groupId, { groupId, index, eventId: event.id, stackKey: `${rect.left},${rect.top},${rect.width},${rect.height}` });
      }
      const next = placeDots(anchors, { width: window.innerWidth, height: window.innerHeight }).flatMap(({ key, x, y }) => {
        const info = meta.get(key);
        return info ? [{ ...info, x, y }] : [];
      });
      elements = found;
      publish(next);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(() => measure(false));
    };

    measure(true);
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    const timer = window.setInterval(() => measure(true), REMEASURE_MS);
    return () => {
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      window.clearInterval(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [groups, route, progress, hidden, publish]);

  // A position measured for an earlier group (or an earlier version of one) is dropped before it renders
  const stacks = useMemo(() => {
    const valid = measured.filter((marker) => byId.get(marker.groupId)?.events[marker.index]?.id === marker.eventId);
    const byStack = new Map<string, Marker[]>();
    valid.forEach((marker) => byStack.set(marker.stackKey, [...(byStack.get(marker.stackKey) ?? []), marker]));
    return [...byStack.entries()];
  }, [measured, byId]);

  if (hidden || !stacks.length) return null;
  return (
    <Layer data-hi-path-layer="">
      {stacks.map(([key, markers]) => (
        <GroupStack key={key} markers={markers} groups={byId} progress={progress} runningId={runningId} onRun={onRun} onStop={onStop} />
      ))}
    </Layer>
  );
};
