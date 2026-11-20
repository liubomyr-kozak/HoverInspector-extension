import styled from "styled-components";
import { tokens } from "@entrypoints/shared/styles/tokens";

export const RepeatsSection = styled.section`
  flex: none;
  border-top: 1px solid ${tokens.color.border};
  background: ${tokens.color.surface};
  font-size: ${tokens.font.size.sm}px;
`;

/** A thin title: no icon, no tint; it stays in view while the rows scroll under it */
export const RepeatsHeader = styled.header`
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 2px 12px;
  background: ${tokens.color.surface};
  color: ${tokens.color.textSecondary};
  font-size: ${tokens.font.size.xs}px;
  font-weight: 500;
`;
