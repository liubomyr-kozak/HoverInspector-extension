import React from "react";
import { PlayCircleOutlined, ReloadOutlined, StepForwardOutlined, StopOutlined } from "@ant-design/icons";
import { Button } from "antd";
import { Tooltip } from "@entrypoints/shared/components/Tooltip";
import { ActionGroup } from "../types";
import { GroupStateKind } from "../utils/pathHelper";
import { GroupActions, StopButton } from "./PathDots.styled";

interface GroupActionButtonsProps {
  group: ActionGroup;
  /** The state of the group, not counting another group blocking it */
  phase: Exclude<GroupStateKind, GroupStateKind.BLOCKED>;
  /** The step Continue goes on with */
  resumeAt: number;
  /** Another group is being replayed: nothing new can start */
  blocked?: boolean;
  /** The one filled button of the list: its first row */
  primary?: boolean;
  onRun: (group: ActionGroup, from: number) => void;
  onStop: () => void;
}

/**
 * The buttons at the end of a row's title line, by state: Run; Continue with an icon Start over; Run again when done;
 * Stop while it runs. Never shrunk. Only the first row of the list is filled; Stop is always danger.
 */
export const GroupActionButtons: React.FC<GroupActionButtonsProps> = ({ group, phase, resumeAt, blocked = false, primary = false, onRun, onStop }) => {
  const type = primary ? "primary" : "default";
  if (phase === GroupStateKind.RUNNING) {
    return (
      <GroupActions data-hi-group-actions="">
        <StopButton size="small" danger disabled={false} icon={<StopOutlined />} aria-label={`Stop ${group.name}`} onClick={onStop}>
          Stop
        </StopButton>
      </GroupActions>
    );
  }
  const resumes = phase === GroupStateKind.PROGRESS || phase === GroupStateKind.STOPPED;
  return (
    <GroupActions data-hi-group-actions="">
      {resumes ? (
        <>
          <Button size="small" type={type} icon={<StepForwardOutlined />} disabled={blocked} aria-label={`Continue ${group.name}`} onClick={() => onRun(group, resumeAt)}>
            Continue
          </Button>
          <Tooltip title="Start over" placement="bottom">
            <Button size="small" icon={<ReloadOutlined />} disabled={blocked} aria-label={`Start over ${group.name}`} onClick={() => onRun(group, 0)} />
          </Tooltip>
        </>
      ) : (
        <Button size="small" type={type} icon={<PlayCircleOutlined />} disabled={blocked} aria-label={`${phase === GroupStateKind.DONE ? "Run again" : "Run"} ${group.name}`} onClick={() => onRun(group, 0)}>
          {phase === GroupStateKind.DONE ? "Run again" : "Run"}
        </Button>
      )}
    </GroupActions>
  );
};
