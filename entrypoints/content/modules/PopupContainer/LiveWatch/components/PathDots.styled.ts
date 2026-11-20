import styled from "styled-components";
import { Button } from "antd";
import { tokens } from "@entrypoints/shared/styles/tokens";
import { ZINDEX_POPUP_WRAPPER } from "@entrypoints/shared/constant/zIndex";
import { DOT_SIZE } from "../utils/pathHelper";

/** Covers the viewport without catching the page's clicks: only the stacks take the pointer. Under the panel. */
export const Layer = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${ZINDEX_POPUP_WRAPPER};
  pointer-events: none;
`;

/** The colour of a group by its index: stable for the group, wraps when there are more groups than colours */
export const groupColor = (index: number): string => tokens.color.group[index % tokens.color.group.length];

/** The number of a group in one colour, on the page and in the panel; the stack offsets keep overlapping ones apart */
export const GroupBadge = styled.span<{ $colorIndex: number }>`
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: ${DOT_SIZE}px;
  height: ${DOT_SIZE}px;
  border-radius: 999px;
  background: ${({ $colorIndex }) => groupColor($colorIndex)};
  color: ${tokens.color.surface};
  font: 700 11px/1 ${tokens.font.family};
`;

/** The buttons at the end of a group row: one line, as wide as they are, never shrinking */
export const GroupActions = styled.div`
  /* The row's toggle button lies under the row's content: the buttons take the pointer back */
  position: relative;
  z-index: 1;
  pointer-events: auto;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
`;

/**
 * Stop while a group runs. The pointer is still where Run was when the button appears, so antd's derived hover red
 * (a faded pink) would make it look disabled: it keeps the solid danger colours, and a light tint on hover.
 */
export const StopButton = styled(Button)`
  &&,
  &&:hover,
  &&:focus,
  &&:active {
    opacity: 1;
    color: ${tokens.color.danger};
    border-color: ${tokens.color.danger};
  }

  &&:hover,
  &&:active {
    color: ${tokens.color.dangerHover};
    border-color: ${tokens.color.dangerHover};
    background: ${tokens.color.dangerBg};
  }
`;

/** A badge placed inside a stack by its offsets */
export const StackBadge = styled(GroupBadge)`
  position: absolute;
`;

/** The overlapping badges of the groups that continue at one element: one button that opens their menu */
export const StackButton = styled.button`
  position: absolute;
  padding: 0;
  border: none;
  background: transparent;
  pointer-events: auto;
  cursor: pointer;
`;
