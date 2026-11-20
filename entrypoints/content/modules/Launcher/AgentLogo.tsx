import React from "react";
import styled, { keyframes } from "styled-components";
import { IconRobot } from "@tabler/icons-react";

import { Tooltip } from "@entrypoints/shared/components/Tooltip";
import { Logo, LogoContainer } from "@entrypoints/shared/components/Logo/Logo";
import { tokens } from "@entrypoints/shared/styles/tokens";
import { BridgeMethod } from "@entrypoints/core/mcp/types";
import type { McpAgentActivity } from "@entrypoints/core/mcp/types";

import { useAgentActivity } from "./useAgentActivity";

/** What the agent is doing, as the tooltip says it */
const ACTIVITY_LABELS: Record<BridgeMethod, string> = {
  [BridgeMethod.STATUS]: "connecting",
  [BridgeMethod.LIST_TABS]: "looking at your tabs",
  [BridgeMethod.TAKE_SCREENSHOT]: "taking a screenshot",
  [BridgeMethod.ANNOTATE]: "marking up the page",
  [BridgeMethod.CLEAR_ANNOTATIONS]: "clearing its marks",
  [BridgeMethod.START_GIF_RECORDING]: "recording a GIF",
  [BridgeMethod.STOP_GIF_RECORDING]: "saving a GIF",
  [BridgeMethod.GET_PAGE_INFO]: "reading the page",
  [BridgeMethod.AUDIT_DESIGN]: "auditing the design",
  [BridgeMethod.GET_DESIGN_THEME]: "reading the palette",
  [BridgeMethod.LIST_CSS_SNAPSHOTS]: "reading CSS snapshots",
  [BridgeMethod.GET_CSS_SNAPSHOT]: "reading a CSS snapshot",
  [BridgeMethod.CAPTURE_CSS_SNAPSHOT]: "capturing a CSS snapshot",
  [BridgeMethod.COMPARE_CSS_SNAPSHOTS]: "comparing CSS snapshots",
  [BridgeMethod.LIST_SCENARIOS]: "reading scenarios",
  [BridgeMethod.GET_SCENARIO]: "reading a scenario",
  [BridgeMethod.SAVE_SCENARIO]: "saving a scenario",
  [BridgeMethod.RUN_SCENARIO]: "running a scenario",
  [BridgeMethod.RUN_STEPS]: "clicking and typing on a page",
  [BridgeMethod.GET_SCENARIO_RUN]: "watching a run",
  [BridgeMethod.GET_LIVE_WATCH_PATTERNS]: "reading Live Watching patterns",
  [BridgeMethod.GET_CONSOLE_LOGS]: "reading the page console",
  [BridgeMethod.GET_NETWORK_REQUESTS]: "reading the page network requests",
  [BridgeMethod.GET_NETWORK_REQUEST]: "reading a network request",
};

const activityText = (activity: McpAgentActivity) =>
  `AI agent is using Hover Inspector: ${ACTIVITY_LABELS[activity.method]}${activity.recordGif ? ", recording a GIF" : ""}`;

const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.45); }
  70% { box-shadow: 0 0 0 6px rgba(37, 99, 235, 0); }
  100% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0); }
`;

// Reuses LogoContainer, so the launcher's narrow layout hides this label the same way it hides "Inspector"
const AgentContainer = styled(LogoContainer)`
  color: ${tokens.color.primary};
`;

const RobotBadge = styled.span`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: ${tokens.color.primaryBg};
  animation: ${pulse} 1.6s ease-out infinite;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

/**
 * The launcher's logo. While an AI agent sends requests through the MCP bridge it turns into a pulsing robot
 * with "AI agent", and the tooltip says what the agent is doing.
 */
export const AgentLogo = () => {
  const activity = useAgentActivity();
  if (!activity) return <Logo />;

  const text = activityText(activity);
  return (
    <Tooltip key={text} title={text} placement="top">
      <AgentContainer role="status" aria-label={text}>
        <RobotBadge aria-hidden="true">
          <IconRobot size={16} />
        </RobotBadge>
        AI agent
      </AgentContainer>
    </Tooltip>
  );
};
