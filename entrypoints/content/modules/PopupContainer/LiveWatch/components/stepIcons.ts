import type React from "react";
import { IconCheckbox, IconClick, IconForms, IconKeyboard, IconSelector, IconWorld } from "@tabler/icons-react";
import { WatchEventKind } from "../types";
import { StepIcon } from "../utils/pathHelper";

export type StepIconComponent = React.ComponentType<{ size?: number; className?: string; stroke?: number }>;

/** The icon of each kind of action: the same in the watch log and in the steps of a group */
export const KIND_ICONS: Record<WatchEventKind, StepIconComponent> = {
  [WatchEventKind.CLICK]: IconClick,
  [WatchEventKind.INPUT]: IconForms,
  [WatchEventKind.SELECT]: IconSelector,
  [WatchEventKind.KEY_PRESS]: IconKeyboard,
  [WatchEventKind.NAVIGATE]: IconWorld,
};

export const STEP_ICONS: Record<StepIcon, StepIconComponent> = {
  [StepIcon.POINTER]: KIND_ICONS[WatchEventKind.CLICK],
  [StepIcon.FIELD]: KIND_ICONS[WatchEventKind.INPUT],
  [StepIcon.CHOICE]: KIND_ICONS[WatchEventKind.SELECT],
  [StepIcon.KEY]: KIND_ICONS[WatchEventKind.KEY_PRESS],
  [StepIcon.PAGE]: KIND_ICONS[WatchEventKind.NAVIGATE],
  [StepIcon.CHECKBOX]: IconCheckbox,
};
