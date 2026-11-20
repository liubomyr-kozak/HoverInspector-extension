import React from "react";
import { Button, Popover } from "antd";
import { IconDotsVertical, IconTrash } from "@tabler/icons-react";
import { IconButton } from "@entrypoints/shared/components/IconButton";
import { shadowBody } from "@entrypoints/shared/utils/shadowBody";
import { usePopoverFocus } from "@entrypoints/shared/utils/usePopoverFocus";

interface StepMoreMenuProps {
  /** The step's sentence: names the menu for screen readers */
  step: string;
  /** Owned by the timeline, which also opens the menu on a right click on the step */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemove: () => void;
}

/** The menu of one step of a group: take it out of the group's list */
export const StepMoreMenu: React.FC<StepMoreMenuProps> = ({ step, open, onOpenChange, onRemove }) => {
  const focus = usePopoverFocus(open, onOpenChange);

  const content = (
    <div ref={focus.contentRef} onBlur={focus.onContentBlur} role="menu" aria-label={`Actions for the step ${step}`} className="flex w-[160px] flex-col gap-1">
      <Button
        type="text"
        size="small"
        role="menuitem"
        className="justify-start"
        icon={<IconTrash size={14} aria-hidden="true" />}
        onClick={() => {
          onOpenChange(false);
          onRemove();
        }}
      >
        Remove this step
      </Button>
    </div>
  );

  return (
    <Popover content={content} trigger="click" placement="bottomRight" open={open} onOpenChange={onOpenChange} getPopupContainer={shadowBody}>
      <IconButton
        ref={focus.triggerRef as React.Ref<HTMLButtonElement>}
        label="Step actions"
        size={20}
        aria-haspopup="menu"
        aria-expanded={open}
        // Out of sight until the row is hovered or focused, but always there for the keyboard
        className={`transition-opacity ${open ? "" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}
      >
        <IconDotsVertical size={14} aria-hidden="true" />
      </IconButton>
    </Popover>
  );
};
