import styled from "styled-components";

import { tokens } from "@entrypoints/shared/styles/tokens";

/** A tool shown on the toolbar (open eye) gets a blue tint, border, icon and title, so it stands out from hidden ones */
export const DraggableItem = styled.div<{ $visible?: boolean }>`
  padding: 4px;
  border: 1px solid ${({ $visible }) => ($visible ? tokens.color.primaryBorder : tokens.color.border)};
  border-radius: ${tokens.radius.md}px;
  background: ${({ $visible }) => ($visible ? tokens.color.primaryBg : tokens.color.surface)};
  display: flex;
  align-items: center;
  gap: 8px;
`;

export const DragHandle = styled.div`
  cursor: grab;
  display: flex;
  align-items: center;
  width: 100%;
`;

export const DragHandleIcon = styled.div`
  display: flex;
  align-items: center;

  svg {
    width: 14px;
  }
`;

export const DragFeatureIcon = styled.div<{ $visible?: boolean }>`
  display: flex;
  align-items: center;
  color: ${({ $visible }) => ($visible ? tokens.color.primary : "inherit")};
`;

export const DragFeatureTitle = styled.button<{ $visible?: boolean }>`
  margin: 0 10px;
  padding: 0;
  border: none;
  background: none;
  color: ${({ $visible }) => ($visible ? tokens.color.primary : "inherit")};
  font: inherit;
  text-align: left;
  cursor: pointer;
`;

export const EyeIconContainer = styled.button<{ $visible?: boolean }>`
  display: flex;
  align-items: center;
  margin-right: 8px;
  padding: 2px;
  border: none;
  border-radius: 4px;
  background: none;
  color: ${({ $visible }) => ($visible ? tokens.color.primary : "inherit")};
  cursor: pointer;
  margin-left: auto;

  svg {
    width: 18px;
    height: 18px;
  }
`;
