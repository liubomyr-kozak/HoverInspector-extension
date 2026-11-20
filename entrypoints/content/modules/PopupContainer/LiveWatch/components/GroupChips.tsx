import React from "react";
import { OrderedListOutlined, RetweetOutlined } from "@ant-design/icons";
import { Tooltip } from "@entrypoints/shared/components/Tooltip";
import { ActionGroup } from "../types";
import { GroupChipKind, groupChips } from "../utils/pathHelper";

interface GroupChipsProps {
  group: ActionGroup;
}

const ICONS: Record<GroupChipKind, React.ReactNode> = {
  [GroupChipKind.STEPS]: <OrderedListOutlined />,
  [GroupChipKind.WALKED]: <RetweetOutlined />,
};

/** What never changes about a group, as icon and number chips on one line: its steps and how often it was walked */
export const GroupChips: React.FC<GroupChipsProps> = ({ group }) => (
  <span data-hi-group-summary="" className="flex flex-none items-center gap-2">
    {groupChips(group).map((chip) => (
      <Tooltip key={chip.kind} title={chip.full} placement="bottom">
        <span role="img" aria-label={chip.full} data-hi-group-chip={chip.kind} className="pointer-events-auto flex items-center gap-1 text-xs text-gray-600">
          <span className="flex flex-none text-[14px]" aria-hidden="true">
            {ICONS[chip.kind]}
          </span>
          <span aria-hidden="true">{chip.text}</span>
        </span>
      </Tooltip>
    ))}
  </span>
);
