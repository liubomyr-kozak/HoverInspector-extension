import React from "react";
import { Button, Popover } from "antd";
import { IconDeviceFloppy, IconDotsVertical, IconEyeOff, IconVideo } from "@tabler/icons-react";
import { IconButton } from "@entrypoints/shared/components/IconButton";
import { shadowBody } from "@entrypoints/shared/utils/shadowBody";
import { usePopoverFocus } from "@entrypoints/shared/utils/usePopoverFocus";
import { ActionGroup } from "../types";

interface GroupMoreMenuProps {
  group: ActionGroup;
  /** Owned by the row, which also opens the menu on a right click */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (group: ActionGroup) => void;
  onGif: (group: ActionGroup) => void;
  onHide: (group: ActionGroup) => void;
}

/** The less common actions of a group row behind one "More actions" button (also opened with a right click on the row) */
export const GroupMoreMenu: React.FC<GroupMoreMenuProps> = ({ group, open, onOpenChange, onSave, onGif, onHide }) => {
  const focus = usePopoverFocus(open, onOpenChange);
  const choose = (action: (group: ActionGroup) => void) => {
    onOpenChange(false);
    action(group);
  };

  const content = (
    <div ref={focus.contentRef} onBlur={focus.onContentBlur} role="menu" aria-label={`More actions for ${group.name}`} className="flex w-[180px] flex-col gap-1">
      <Button type="text" size="small" role="menuitem" className="justify-start" icon={<IconVideo size={14} aria-hidden="true" />} onClick={() => choose(onGif)}>
        Generate GIF
      </Button>
      <Button type="text" size="small" role="menuitem" className="justify-start" icon={<IconDeviceFloppy size={14} aria-hidden="true" />} onClick={() => choose(onSave)}>
        Save as scenario
      </Button>
      <Button type="text" size="small" role="menuitem" className="justify-start" icon={<IconEyeOff size={14} aria-hidden="true" />} onClick={() => choose(onHide)}>
        Hide this group
      </Button>
    </div>
  );

  return (
    <Popover content={content} trigger="click" placement="bottomRight" open={open} onOpenChange={onOpenChange} getPopupContainer={shadowBody}>
      <IconButton ref={focus.triggerRef as React.Ref<HTMLButtonElement>} label="More actions" size={24} aria-haspopup="menu" aria-expanded={open}>
        <IconDotsVertical size={16} aria-hidden="true" />
      </IconButton>
    </Popover>
  );
};
