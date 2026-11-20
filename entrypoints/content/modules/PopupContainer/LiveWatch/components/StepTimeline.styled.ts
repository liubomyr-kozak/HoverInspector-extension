import styled, { css, keyframes } from "styled-components";
import { tokens } from "@entrypoints/shared/styles/tokens";
import { DOT_SIZE, StepState } from "../utils/pathHelper";

/** Width of the gutter: the same as the group's number badge, so the line runs under its centre */
export const GUTTER = DOT_SIZE;
const LINE = 2;
const NODE = 16;

const ring = keyframes`
  from { box-shadow: 0 0 0 0 var(--hi-node-halo); }
  to { box-shadow: 0 0 0 6px transparent; }
`;

/** The left column of a timeline row: the line runs through it and the node sits on the line */
export const Gutter = styled.span`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  width: ${GUTTER}px;
`;

/** Half of the line: the upper half runs to the node, the lower half on from it */
export const LineHalf = styled.span<{ $half: "top" | "bottom"; $on: boolean; $color: string }>`
  position: absolute;
  left: ${(GUTTER - LINE) / 2}px;
  width: ${LINE}px;
  ${({ $half }) => ($half === "top" ? "top: 0; height: 50%;" : "top: 50%; bottom: 0;")}
  background: ${({ $on, $color }) => ($on ? $color : tokens.color.border)};
`;

const nodeLook = ($state: StepState, $color: string) => {
  switch ($state) {
    case StepState.DONE:
      return css`
        background: ${$color};
        color: ${tokens.color.surface};
      `;
    case StepState.NEXT:
      return css`
        background: ${tokens.color.surface};
        border: 2px solid ${$color};
      `;
    case StepState.PLAYING:
      return css`
        background: ${tokens.color.surface};
        border: 2px solid ${$color};
        --hi-node-halo: color-mix(in srgb, ${$color} 45%, transparent);
        animation: ${ring} 1.4s ease-out infinite;

        &::after {
          content: "";
          width: 6px;
          height: 6px;
          border-radius: 999px;
          background: ${$color};
        }

        @media (prefers-reduced-motion: reduce) {
          animation: none;
        }
      `;
    case StepState.STOPPED:
      return css`
        background: ${tokens.color.surface};
        border: 2px solid ${tokens.color.danger};
        color: ${tokens.color.danger};
      `;
    default:
      return css`
        width: 8px;
        height: 8px;
        background: ${tokens.color.borderStrong};
      `;
  }
};

/** The marker of a step on the line (16px; a step still to do is a small dot) */
export const Node = styled.span<{ $state: StepState; $color: string }>`
  position: relative;
  z-index: 1;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: ${NODE}px;
  height: ${NODE}px;
  border-radius: 999px;
  font: 700 10px/1 ${tokens.font.family};
  ${({ $state, $color }) => nodeLook($state, $color)}
`;
