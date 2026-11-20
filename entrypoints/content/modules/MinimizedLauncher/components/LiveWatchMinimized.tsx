import React, { useState } from "react";
import { useSelector } from "react-redux";
import { Button, Popover } from "antd";
import { IconPlayerPlayFilled, IconPlayerStopFilled, IconX } from "@tabler/icons-react";
import { selectExecuting, selectRecording } from "@entrypoints/content/store/automation/automation.slice";
import { LIVE_WATCH } from "@entrypoints/content/modules/Launcher/LauncherIcons";
import { setLiveWatchMinimized } from "@entrypoints/content/modules/PopupContainer/LiveWatch/store";
import { usePillGroups } from "@entrypoints/content/modules/PopupContainer/LiveWatch/pillGroups";
import { Tooltip } from "@entrypoints/shared/components/Tooltip";
import { shadowBody } from "@entrypoints/shared/utils/shadowBody";
import { FeatureContainer, MainButton, QuickAction, RecordingIndicator } from "../MinimizedLauncher.styled";

const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

/**
 * Live Watching in the minimized pill: a click lists the action groups with Run; the X brings the log
 * window back. Watching and replays go on while it is folded.
 */
export const LiveWatchMinimized: React.FC = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { groups, runningId, run, stop } = usePillGroups();
  const recording = useSelector(selectRecording);
  const executing = useSelector(selectExecuting);
  const watching = !recording && !executing;

  const popoverContent = (
    <div className="flex w-[260px] max-w-full flex-col gap-1 text-sm text-gray-800">
      <div className="mb-1 font-semibold text-gray-600">Action groups</div>
      {groups.length === 0 && <div className="py-1 text-gray-500">No groups yet. Repeat a few steps and they show up here.</div>}
      {groups.map((group) => {
        const isRunning = group.id === runningId;
        return (
          <div key={group.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate" title={group.name}>
                {group.name}
              </span>
              <span className="text-xs text-gray-500">
                {plural(group.events.length, "step")} · x{group.count}
              </span>
            </span>
            {isRunning ? (
              <Button size="small" danger icon={<IconPlayerStopFilled size={14} aria-hidden="true" />} onClick={stop}>
                Stop
              </Button>
            ) : (
              <Button
                size="small"
                disabled={runningId !== null}
                icon={<IconPlayerPlayFilled size={14} aria-hidden="true" />}
                onClick={() => {
                  run(group);
                  setMenuOpen(false);
                }}
              >
                Run
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <FeatureContainer>
      <Popover
        content={popoverContent}
        trigger="click"
        placement="top"
        open={menuOpen}
        onOpenChange={setMenuOpen}
        getPopupContainer={shadowBody}
      >
        <MainButton type="button" active={menuOpen} aria-haspopup="dialog" aria-expanded={menuOpen}>
          <div className="drag-handle flex items-center gap-2">
            <LIVE_WATCH.icon size={16} aria-hidden="true" />
            {LIVE_WATCH.title}
          </div>

          <RecordingIndicator status={watching ? "active" : "idle"} />

          <Tooltip title="Show the window">
            <QuickAction
              as="button"
              type="button"
              aria-label="Show the Live Watching window"
              onClick={(event: React.MouseEvent) => {
                event.stopPropagation();
                setLiveWatchMinimized(false);
              }}
            >
              <IconX size={14} aria-hidden="true" />
            </QuickAction>
          </Tooltip>
        </MainButton>
      </Popover>
    </FeatureContainer>
  );
};
