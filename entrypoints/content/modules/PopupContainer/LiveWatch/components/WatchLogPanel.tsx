import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import { Button, Input } from "antd";
import {
  IconDeviceFloppy,
  IconListCheck,
  IconPlayerPlayFilled,
  IconPlayerSkipForward,
  IconPlayerStopFilled,
  IconRefresh,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { ScenarioStatus, selectStatus } from "@entrypoints/content/store/automation/automation.slice";
import { playDraftWithGifWatcher, saveScenarioWatcher } from "@entrypoints/content/store/automation/automation.saga.action";
import { ResizableModal } from "@entrypoints/shared/components/FloatingModal/ResizableModal";
import { FeatureIcon } from "@entrypoints/shared/components/FeatureIcon";
import { IconButton } from "@entrypoints/shared/components/IconButton";
import { EmptyState } from "@entrypoints/shared/components/EmptyState";
import { PortalModalHeaderButtons } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/components/ScenarioPortalHeaderButtons";
import { FeatureTitle, FeatureTitleText } from "@entrypoints/content/modules/PopupContainer/PopupContainer.styled";
import { Scenario, StepType } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/types";
import { LIVE_WATCH } from "@entrypoints/content/modules/Launcher/LauncherIcons";
import { TbWindowMinimize } from "react-icons/tb";
import { dismissPattern, removeGroupStep, setLiveWatchEnabled, setLiveWatchMinimized, updateWatchPanel } from "../store";
import { publishPillGroups } from "../pillGroups";
import { ActionGroup, GroupOutcome, GroupOutcomeKind, LiveWatchSettings, WatchEvent, WatchEventKind, WatchLogItem, WatchLogMode } from "../types";
import { isOutcomeActive } from "../replaySession";
import { useGroupExpansion } from "../hooks/useGroupExpansion";
import { ReplayPhase, useLogReplay } from "../useLogReplay";
import { clearWatchLog, deleteWatchEvents, WatchLogSnapshot } from "../useWatchLog";
import { itemsToSteps, logItems, sourceIdsOf } from "../utils/smartLog";
import { EMPTY_SELECTION, ListSelection, moveFocus, pruneSelection, selectAll, selectedInOrder, selectRow } from "../utils/selection";
import { eventsToSteps } from "../utils/patterns";
import { currentStepIndex, groupHiddenId, groupNavigation, isBareLabel, MIN_GROUP_STEPS, playedStepIndex, rankGroups, stepText, typedValuesFor } from "../utils/pathHelper";
import { routeOf } from "../utils/routes";
import { watchLogExport, watchLogFileName } from "../utils/exportLog";
import { PathDots } from "./PathDots";
import { PathSection } from "./PathSection";
import { TargetHighlight } from "./TargetHighlight";
import { WatchLogSettings } from "./WatchLogSettings";
import { WatchLogRow } from "./WatchLogRow";
import { Chip, DOCK_DEFAULT_SHARE, DOCK_EXPANDED_SHARE, DOCK_MIN_HEIGHT, DockArea, FooterBar, ListViewport, Splitter, LiveDot, Progress, ReplayBar, ROW_HEIGHT, StatusLine } from "./WatchLogPanel.styled";

interface WatchLogPanelProps {
  settings: LiveWatchSettings;
  log: WatchLogSnapshot;
  /** Whether this tab is being watched right now (not paused by recording or playback) */
  watching: boolean;
  /** Every journey the user keeps repeating on this site, walked or detected (see buildGroups) */
  groups: ActionGroup[];
  /** This site's journey (see journeyActions): where the user is in each group */
  recentActions: WatchEvent[];
  /** Docked under the list: the suggestion card, so live watching shows one window */
  children?: React.ReactNode;
}

/** Rows rendered above and below the visible ones, so fast scrolling shows no gaps */
const OVERSCAN = 8;

const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

interface ReplayHeadlineProps {
  /** "Playing", "Played": what the replay does */
  lead: string;
  /** The group's name: the first thing to be cut when the room is short */
  name?: string;
  /** The step count, the outcome or the question: never cut */
  count: string;
  /** The step's sentence: cut before the count, after the name */
  detail?: string;
}

/** The replay's headline in one line: the name of the group gives way first, then the step's text; the count stays whole */
const ReplayHeadline: React.FC<ReplayHeadlineProps> = ({ lead, name, count, detail }) => (
  <span className="flex min-w-0 flex-1 items-baseline gap-1 font-medium text-gray-800" data-hi-replay-headline="">
    {lead && <span className="flex-none">{lead}</span>}
    {name && (
      <span className="min-w-0 shrink-[4] truncate" title={name} data-hi-replay-name="">
        {name}
      </span>
    )}
    <span className="flex-none whitespace-nowrap" data-hi-replay-count="">
      {name || lead ? "· " : ""}
      {count}
    </span>
    {detail && (
      <span className="min-w-0 shrink truncate" title={detail}>
        · {detail}
      </span>
    )}
  </span>
);

const buttonIcon = (Icon: React.ComponentType<{ size?: number }>) => (
  <span className="flex items-center">
    <Icon size={14} />
  </span>
);

const scenarioTitle = (items: WatchLogItem[]) => {
  const labels = items.map((item) => item.event.label).filter(Boolean);
  const shown = labels.slice(0, 3).join(", ") + (labels.length > 3 ? "…" : "");
  return [shown || "Watched steps", window.location.hostname].filter(Boolean).join(" · ");
};

/**
 * The watch log: every action live watching noted, in a panel the user can drag and resize anywhere.
 * Smart view (merged, what a scenario needs) or raw view (every event). Rows are selected like files
 * (click, Shift+click, Ctrl/Cmd+click, arrows, Ctrl/Cmd+A) and the selection can be played right away,
 * across page loads, or saved as a scenario.
 */
export const WatchLogPanel: React.FC<WatchLogPanelProps> = ({ settings, log, watching, groups, recentActions, children }) => {
  const dispatch = useDispatch();
  const status = useSelector(selectStatus);
  const { replay, outcomes: storedOutcomes, play, stop, provideValue, retry, skip, dismiss } = useLogReplay();

  // This site's actions only, unless the user asked for every site: work on one site is what gets repeated
  const events = useMemo(() => {
    const kept = log.events.slice(-settings.limit);
    return settings.allSites ? kept : kept.filter((event) => event.origin === window.location.origin);
  }, [log.events, settings.limit, settings.allSites]);
  const items = useMemo(() => logItems(events, settings.mode), [events, settings.mode]);
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const [selection, setSelection] = useState<ListSelection>(EMPTY_SELECTION);
  const [hovered, setHovered] = useState<WatchEvent | null>(null);
  const [typed, setTyped] = useState("");

  useEffect(() => setSelection((current) => pruneSelection(current, ids)), [ids]);

  const selected = useMemo(() => selectedInOrder(items, selection), [items, selection]);

  // "Review": the list shows only the selected rows, in the order they will play
  const [reviewing, setReviewing] = useState(false);
  useEffect(() => {
    if (!selected.length) setReviewing(false);
  }, [selected.length]);
  const shownItems = reviewing ? selected : items;
  // The groups take the whole panel; the log is out of sight while they do (reviewing the selection brings it back)
  const full = settings.panel.dockFull && !reviewing && groups.length > 0;

  const shownIds = useMemo(() => shownItems.map((item) => item.id), [shownItems]);

  // ---- windowed list

  const viewportRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  // Follow new rows while the list is scrolled to the end
  const followRef = useRef(true);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => setViewportHeight(viewport.clientHeight));
    observer.observe(viewport);
    setViewportHeight(viewport.clientHeight);
    return () => observer.disconnect();
    // The list is gone while the window is minimized and new when it comes back
  }, [settings.panel.minimized]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (viewport && followRef.current) viewport.scrollTop = viewport.scrollHeight;
  }, [shownItems.length, viewportHeight]);

  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(shownItems.length, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN);

  const scrollToRow = (id: string) => {
    const viewport = viewportRef.current;
    const index = shownIds.indexOf(id);
    if (!viewport || index < 0) return;
    const top = index * ROW_HEIGHT;
    if (top < viewport.scrollTop) viewport.scrollTop = top;
    else if (top + ROW_HEIGHT > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = top + ROW_HEIGHT - viewport.clientHeight;
  };

  const playingRowId = replay && replay.phase !== ReplayPhase.DONE ? replay.rowIds[replay.index] : undefined;
  useEffect(() => {
    if (playingRowId) scrollToRow(playingRowId);
  }, [playingRowId]);

  // The log row that holds each event, to show a replay's progress in the list
  const rowOfEvent = useMemo(() => {
    const rows = new Map<string, string>();
    items.forEach((item) => item.sourceIds.forEach((id) => rows.set(id, item.id)));
    return rows;
  }, [items]);

  // ---- splitter between the log and the groups

  const dockRef = useRef<HTMLDivElement>(null);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  // The panel body the groups and the log share: the groups take at most their share of it (see dockShare) unless the user dragged the splitter
  const [bodyHeight, setBodyHeight] = useState(0);
  useLayoutEffect(() => {
    const body = dockRef.current?.parentElement;
    if (!body) return;
    const observer = new ResizeObserver(() => setBodyHeight(body.clientHeight));
    observer.observe(body);
    setBodyHeight(body.clientHeight);
    return () => observer.disconnect();
  }, [settings.panel.minimized]);
  // A saved height too small for two rows (one from an older layout, or from a smaller panel) is ignored: the groups fit their rows
  const savedDockHeight = settings.panel.dockHeight >= DOCK_MIN_HEIGHT ? settings.panel.dockHeight : 0;
  const dockHeight = dragHeight ?? savedDockHeight;

  /** The tallest the groups may get: the log keeps four rows */
  const maxDockHeight = () => (dockRef.current?.offsetHeight ?? 0) + (viewportRef.current?.clientHeight ?? 0) - ROW_HEIGHT * 4;
  const minDockHeight = () => Math.min(DOCK_MIN_HEIGHT, maxDockHeight());
  const clampDock = (height: number) => Math.round(Math.max(minDockHeight(), Math.min(maxDockHeight(), height)));

  const onSplitterPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !dockRef.current) return;
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = dockRef.current.offsetHeight;
    const limit = maxDockHeight();
    const lowest = minDockHeight();
    const splitter = event.currentTarget;
    splitter.setPointerCapture(event.pointerId);
    let height = startHeight;
    const onMove = (move: PointerEvent) => {
      // The groups are under the splitter: dragging it up makes them taller
      height = Math.round(Math.max(lowest, Math.min(limit, startHeight - (move.clientY - startY))));
      setDragHeight(height);
    };
    const onUp = () => {
      splitter.removeEventListener("pointermove", onMove);
      splitter.removeEventListener("pointerup", onUp);
      splitter.removeEventListener("pointercancel", onUp);
      updateWatchPanel({ dockHeight: height });
      setDragHeight(null);
    };
    splitter.addEventListener("pointermove", onMove);
    splitter.addEventListener("pointerup", onUp);
    splitter.addEventListener("pointercancel", onUp);
  };

  const onSplitterKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? ROW_HEIGHT * 3 : ROW_HEIGHT;
    const current = dockRef.current?.offsetHeight ?? 0;
    if (event.key === "ArrowUp") updateWatchPanel({ dockHeight: clampDock(current + step) });
    else if (event.key === "ArrowDown") updateWatchPanel({ dockHeight: clampDock(current - step) });
    else return;
    event.preventDefault();
  };

  // ---- actions

  const downloadLog = () => {
    const json = JSON.stringify(watchLogExport(log.events, log.values), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = watchLogFileName();
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const busy = !!replay && replay.phase !== ReplayPhase.DONE;

  const playSelected = () => {
    if (!selected.length) return;
    const rowIds: string[] = [];
    const steps = selected.flatMap((item) => {
      const itemSteps = itemsToSteps([item], log.values);
      itemSteps.forEach(() => rowIds.push(item.id));
      return itemSteps;
    });
    if (!steps.length) {
      toast.info("Nothing to play in the selected rows");
      return;
    }
    play(steps, rowIds);
  };

  // ---- groups: markers on the page and the section under the log

  const route = routeOf(window.location.href);
  const replayGroup = replay?.group;
  // How the last replay of each group ended (kept across page loads, see useLogReplay): "Done" or "Stopped" stays on the row until that group runs again
  const outcomes = useMemo(() => {
    const byGroup = new Map<string, GroupOutcome>();
    storedOutcomes.forEach((stored) => {
      if (!isOutcomeActive(stored) || !groups.some((group) => group.id === stored.groupId)) return;
      byGroup.set(
        stored.groupId,
        stored.outcome === GroupOutcomeKind.STOPPED
          ? { id: stored.groupId, kind: GroupOutcomeKind.STOPPED, step: stored.step, reason: stored.reason || "The element was not found.", finishedAt: stored.finishedAt }
          : { id: stored.groupId, kind: GroupOutcomeKind.DONE, finishedAt: stored.finishedAt },
      );
    });
    return byGroup;
  }, [storedOutcomes, groups]);
  const progress = useMemo(
    () =>
      new Map(
        groups.map((group) => {
          const outcome = outcomes.get(group.id);
          // A finished group is at its end, a stopped one is at the step that stopped; otherwise it is where the user's actions left it
          if (outcome?.kind === GroupOutcomeKind.DONE) return [group.id, group.events.length];
          if (outcome?.kind === GroupOutcomeKind.STOPPED) return [group.id, outcome.step ?? 0];
          return [group.id, currentStepIndex(group.events, recentActions, Date.now())];
        }),
      ),
    [groups, recentActions, outcomes],
  );

  // The group the replay plays, also on the page its steps led to (the replay keeps it): its step is where the replay is
  const running = useMemo(() => {
    if (!replay || !replayGroup || replay.phase === ReplayPhase.DONE) return null;
    return groups.some((group) => group.id === replayGroup.id)
      ? { id: replayGroup.id, step: playedStepIndex(replay.index, replayGroup.insertAt) }
      : null;
  }, [replay, replayGroup, groups]);

  const ranked = useMemo(() => rankGroups(groups, progress, route, running?.id ?? null), [groups, progress, route, running?.id]);

  // Which groups show their steps; the dock grows while one does.
  const { expandedIds, toggle: toggleExpanded } = useGroupExpansion();
  // An id of a group that is no longer listed counts as closed
  const anyExpanded = ranked.some((group) => expandedIds.has(group.id));
  const dockShare = anyExpanded ? DOCK_EXPANDED_SHARE : DOCK_DEFAULT_SHARE;
  const dockMax = Math.floor(bodyHeight * dockShare);

  const playGroup = (group: ActionGroup, from: number) => {
    const steps = eventsToSteps(group.events, typedValuesFor(group.events, log.values));
    const rowIds = group.events.map((event) => rowOfEvent.get(event.id) ?? event.id);
    // Its first step (or the one it goes on with) would not find its element here: go to that page first
    const navigation = groupNavigation(group.events, from, route);
    if (navigation) {
      steps.splice(navigation.insertAt, 0, { type: StepType.NAVIGATE, value: navigation.url, enableNavigation: true });
      rowIds.splice(navigation.insertAt, 0, rowIds[navigation.insertAt]);
    }
    // A step of a group is an action of the smart view: its row is the one that holds the event
    play(steps, rowIds, from, { id: group.id, insertAt: navigation?.insertAt ?? null });
  };

  // The minimized pill lists the groups and runs them through this window's replay
  const pillActionsRef = useRef({ run: (group: ActionGroup) => playGroup(group, 0), stop });
  pillActionsRef.current = { run: (group) => playGroup(group, 0), stop };
  const runningGroupId = running?.id ?? null;
  useEffect(() => {
    publishPillGroups({
      groups: ranked,
      runningId: runningGroupId,
      run: (group) => pillActionsRef.current.run(group),
      stop: () => pillActionsRef.current.stop(),
    });
  }, [ranked, runningGroupId]);
  useEffect(() => () => publishPillGroups(null), []);

  const saveGroup = (group: ActionGroup) => {
    if (status !== ScenarioStatus.IDLE) {
      toast.error("Finish recording or editing the current scenario first");
      return;
    }
    const scenario: Scenario = {
      title: [group.name, window.location.hostname].filter(Boolean).join(" · "),
      description: "Saved from live watching",
      tags: [],
      category: "",
      repeat: 1,
      data: eventsToSteps(group.events, typedValuesFor(group.events, log.values)),
    };
    dispatch(saveScenarioWatcher.getPayload({ scenario }));
    // It is a scenario now: the group is not listed again
    dismissPattern(groupHiddenId(group.id));
    toast.success("Saved as a scenario");
  };

  const hideGroup = (group: ActionGroup) => {
    if (running?.id === group.id) stop();
    dismissPattern(groupHiddenId(group.id));
  };

  const removeStep = (group: ActionGroup, index: number) => {
    if (group.events.length <= MIN_GROUP_STEPS) return;
    // The played steps and their indices belong to the old list
    if (running?.id === group.id) stop();
    removeGroupStep(group.id, group.sourceIndex?.[index] ?? index);
  };

  // Plays the group on this page and records it as a GIF, without saving a scenario first
  const gifGroup = (group: ActionGroup) => {
    if (busy || status !== ScenarioStatus.IDLE) {
      toast.error(busy ? "Wait for the replay to finish first" : "Finish recording or editing the current scenario first");
      return;
    }
    // A GIF run ends where the page changes, so it can only start on the page the group starts on
    if (groupNavigation(group.events, 0, route)) {
      toast.info("Open the page this group starts on, then record the GIF");
      return;
    }
    const steps = eventsToSteps(group.events, typedValuesFor(group.events, log.values));
    dispatch(playDraftWithGifWatcher.getPayload({ title: [group.name, window.location.hostname].filter(Boolean).join(" · "), steps }));
  };

  const saveSelected = () => {
    if (!selected.length) return;
    if (status !== ScenarioStatus.IDLE) {
      toast.error("Finish recording or editing the current scenario first");
      return;
    }
    const scenario: Scenario = {
      title: scenarioTitle(selected),
      description: "Saved from live watching",
      tags: [],
      category: "",
      repeat: 1,
      data: itemsToSteps(selected, log.values),
    };
    dispatch(saveScenarioWatcher.getPayload({ scenario }));
    toast.success(`Saved ${plural(scenario.data.length, "step")} as a scenario`);
  };

  const deleteSelected = () => {
    if (!selected.length) return;
    deleteWatchEvents(sourceIdsOf(selected));
    setSelection(EMPTY_SELECTION);
  };

  // Closing the tool stops watching; the log stays for the next time
  const close = () => {
    stop();
    setLiveWatchEnabled(false);
  };

  const onRowClick = (event: React.MouseEvent, id: string) => {
    viewportRef.current?.focus();
    setSelection((current) => selectRow(current, shownIds, id, { range: event.shiftKey, toggle: event.ctrlKey || event.metaKey }));
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const toggle = event.ctrlKey || event.metaKey;
    let next: ListSelection | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      next = moveFocus(selection, shownIds, event.key === "ArrowDown" ? 1 : -1, event.shiftKey);
    } else if (event.key === "Home" || event.key === "End") {
      next = moveFocus(selection, shownIds, event.key === "End" ? shownIds.length : -shownIds.length, event.shiftKey);
    } else if (toggle && event.key.toLowerCase() === "a") {
      next = selectAll(shownIds);
    } else if (event.key === "Escape" && selection.selected.size) {
      // Handled here, so the global Esc shortcut doesn't switch the extension off
      event.stopPropagation();
      next = EMPTY_SELECTION;
    } else if (event.key === " " && selection.focus) {
      next = selectRow(selection, shownIds, selection.focus, { toggle: true });
    } else if (event.key === "Enter") {
      playSelected();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      deleteSelected();
    } else {
      return;
    }
    event.preventDefault();
    if (next) {
      setSelection(next);
      if (next.focus) scrollToRow(next.focus);
    }
  };

  // Typing step without text: ask for it
  useEffect(() => {
    if (replay?.phase === ReplayPhase.WAITING_VALUE) setTyped("");
  }, [replay?.phase, replay?.index]);

  const title = (
    <FeatureTitle className="flex-1 min-w-0">
      <FeatureIcon icon={LIVE_WATCH.icon} size={18} />
      <FeatureTitleText title={LIVE_WATCH.title}>{LIVE_WATCH.title}</FeatureTitleText>
      <LiveDot $on={watching} role="img" aria-label={watching ? "Watching this tab" : "Paused"} title={watching ? "Watching this tab" : "Paused"} />
      <PortalModalHeaderButtons>
        <Chip $tone="muted" className="normal-case">
          {plural(settings.mode === WatchLogMode.RAW ? events.length : items.length, settings.mode === WatchLogMode.RAW ? "event" : "step")}
        </Chip>
        <WatchLogSettings settings={settings} hasEvents={log.events.length > 0} busy={busy} onDownload={downloadLog} onClear={() => clearWatchLog()} />
        <IconButton label="Minimize Live Watching" onClick={() => setLiveWatchMinimized(true)}>
          <TbWindowMinimize aria-hidden="true" />
        </IconButton>
      </PortalModalHeaderButtons>
    </FeatureTitle>
  );

  const current = replay ? replay.steps[replay.index] : undefined;
  // The group a replay plays, and the page of the step it is at: what the footer names
  const footerGroup = replay?.group ? groups.find((group) => group.id === replay.group?.id) : undefined;
  const footerPage = footerGroup && replay?.group ? footerGroup.pages[playedStepIndex(replay.index, replay.group.insertAt)] ?? "" : "";
  const currentItem = playingRowId ? items.find((item) => item.id === playingRowId) : undefined;

  // Actions only for a selection; without one the footer says how to make one
  const footer = selected.length ? (
    <FooterBar>
      <span className="mr-auto whitespace-nowrap text-xs font-medium text-gray-600">{selected.length.toLocaleString()} selected</span>
      <IconButton
        label={reviewing ? "Show the whole log" : "Review the selected steps in play order"}
        size={26}
        active={reviewing}
        onClick={() => setReviewing(!reviewing)}
      >
        <IconListCheck size={16} aria-hidden="true" />
      </IconButton>
      <IconButton label="Delete the selected steps" size={26} disabled={busy} onClick={deleteSelected}>
        <IconTrash size={16} aria-hidden="true" />
      </IconButton>
      <Button
        size="small"
        icon={buttonIcon(IconDeviceFloppy)}
        disabled={busy}
        onClick={saveSelected}
        title="Save as scenario"
        aria-label="Save as scenario"
      >
        Save
      </Button>
      <Button size="small" type="primary" icon={buttonIcon(IconPlayerPlayFilled)} disabled={busy} onClick={playSelected}>
        Play
      </Button>
    </FooterBar>
  ) : (
    items.length > 0 &&
    !full && (
      <FooterBar>
        <span className="text-xs text-gray-500">Select steps to play or save them · Shift+click for a range</span>
      </FooterBar>
    )
  );

  return (
    <>
      <ResizableModal
        isOpen={!settings.panel.minimized}
        position="fixed"
        title={title}
        footer={footer}
        onClose={close}
        initialPosition={{ x: settings.panel.x, y: settings.panel.y }}
        initialSize={{ width: settings.panel.width, height: settings.panel.height }}
        onPositionChange={(x, y) => updateWatchPanel({ x, y })}
        onSizeChange={(width, height) => updateWatchPanel({ width, height })}
        minWidth={300}
        minHeight={260}
      >
        {hovered && hovered.origin === window.location.origin && hovered.xpath && (
          <TargetHighlight xpath={hovered.xpath} alternativeXpaths={hovered.alternativeXpaths} />
        )}
        {reviewing && (
          <StatusLine role="status">
            <IconListCheck size={14} className="flex-none text-blue-600" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">Selected steps, in play order</span>
            <Button size="small" type="link" className="px-0" onClick={() => setReviewing(false)}>
              Show all
            </Button>
          </StatusLine>
        )}
        {!watching && (
          <StatusLine role="status">
            <LiveDot $on={false} aria-hidden="true" />
            <span className="min-w-0 truncate">Paused while a scenario records or plays</span>
          </StatusLine>
        )}
        <ListViewport
          ref={viewportRef}
          role="listbox"
          aria-multiselectable="true"
          aria-label="Watched actions"
          aria-activedescendant={selection.focus ? `hi-watch-row-${selection.focus}` : undefined}
          tabIndex={0}
          hidden={full}
          style={{ "--row-number-digits": String(shownItems.length).length } as React.CSSProperties}
          onKeyDown={onKeyDown}
          onScroll={(event) => {
            const viewport = event.currentTarget;
            setScrollTop(viewport.scrollTop);
            followRef.current = viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - ROW_HEIGHT;
          }}
          onMouseLeave={() => setHovered(null)}
        >
          {!items.length && log.loaded && (
            <EmptyState
              icon={<LIVE_WATCH.icon size={28} aria-hidden="true" />}
              {...(log.events.length && !settings.allSites
                ? { title: "Nothing on this site yet", description: "Other sites' actions are kept: Show every site in the settings lists them." }
                : { title: "Nothing watched yet", description: "Click, type and move between pages: every action shows up here." })}
              className="py-8"
            />
          )}
          <div style={{ height: shownItems.length * ROW_HEIGHT }} aria-hidden={!shownItems.length}>
            {shownItems.slice(first, last).map((item, offset) => {
              const index = first + offset;
              return (
                <WatchLogRow
                  key={item.id}
                  item={item}
                  number={index + 1}
                  top={index * ROW_HEIGHT}
                  selected={selection.selected.has(item.id)}
                  focused={selection.focus === item.id}
                  playing={item.id === playingRowId}
                  onClick={onRowClick}
                  onHover={setHovered}
                />
              );
            })}
          </div>
        </ListViewport>
        {groups.length > 0 && !full && (
          <Splitter
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize the action groups: arrow keys, double click for the whole panel"
            tabIndex={0}
            onPointerDown={onSplitterPointerDown}
            onKeyDown={onSplitterKeyDown}
            onDoubleClick={() => updateWatchPanel({ dockFull: true })}
          />
        )}
        <DockArea ref={dockRef} $height={dockHeight} $max={dockMax} $expanded={anyExpanded} $full={full}>
          <PathSection
            groups={ranked}
            route={route}
            progress={progress}
            running={running}
            outcomes={outcomes}
            expandedIds={expandedIds}
            onToggleExpanded={toggleExpanded}
            onRun={playGroup}
            onStop={stop}
            onSave={saveGroup}
            onHide={hideGroup}
            onRemoveStep={removeStep}
            onGif={gifGroup}
            full={full}
            onToggleFull={() => updateWatchPanel({ dockFull: !full })}
          />
          {children}
        </DockArea>
        {replay && (
          <ReplayBar role="status" aria-live="polite">
            <div className="flex items-center gap-2">
              <ReplayHeadline
                lead={
                  replay.phase === ReplayPhase.DONE
                    ? "Played"
                    : replay.phase === ReplayPhase.FAILED
                      ? ""
                      : replay.phase === ReplayPhase.WAITING_VALUE
                        ? ""
                        : "Playing"
                }
                name={replay.phase === ReplayPhase.WAITING_VALUE ? undefined : footerGroup?.name}
                count={
                  replay.phase === ReplayPhase.DONE
                    ? plural(footerGroup ? footerGroup.events.length : replay.steps.length, "step")
                    : replay.phase === ReplayPhase.FAILED
                      ? `step ${replay.index + 1} didn't work`
                      : replay.phase === ReplayPhase.WAITING_VALUE
                        ? `What goes in ${currentItem && !isBareLabel(currentItem.event.label) ? `"${currentItem.event.label}"` : "the field"}?`
                        : `step ${replay.index + 1} of ${replay.steps.length}`
                }
                detail={replay.phase === ReplayPhase.PLAYING && currentItem ? stepText(currentItem.event, footerPage) : undefined}
              />
              {busy ? (
                <Button size="small" type="text" danger icon={buttonIcon(IconPlayerStopFilled)} onClick={stop}>
                  Stop
                </Button>
              ) : (
                <IconButton label="Close" size={24} onClick={dismiss}>
                  <IconX size={14} aria-hidden="true" />
                </IconButton>
              )}
            </div>
            {busy && <Progress $value={replay.index / Math.max(1, replay.steps.length)} aria-hidden="true" />}
            {replay.phase === ReplayPhase.FAILED && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 text-xs text-red-700">{replay.error || "The element was not found."}</span>
                <Button size="small" type="primary" icon={buttonIcon(IconRefresh)} onClick={retry}>
                  Try again
                </Button>
                <Button size="small" icon={buttonIcon(IconPlayerSkipForward)} onClick={skip}>
                  Skip
                </Button>
              </div>
            )}
            {replay.phase === ReplayPhase.WAITING_VALUE && current && (
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  provideValue(typed);
                }}
              >
                <Input
                  size="small"
                  autoFocus
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  aria-label="Text to type"
                  placeholder="Text to type"
                />
                <Button size="small" type="primary" htmlType="submit">
                  Fill
                </Button>
                <Button size="small" icon={buttonIcon(IconPlayerSkipForward)} onClick={skip}>
                  Skip
                </Button>
              </form>
            )}
          </ReplayBar>
        )}
      </ResizableModal>
      {settings.showPathDots && ranked.length > 0 && (
        <PathDots
          groups={ranked}
          route={route}
          progress={progress}
          // Paused: the markers stay out of the way. While a group runs they stay, for Stop.
          hidden={!watching}
          runningId={running?.id ?? null}
          onRun={playGroup}
          onStop={stop}
        />
      )}
    </>
  );
};
