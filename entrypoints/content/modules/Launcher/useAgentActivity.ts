import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

import { MCP_AGENT_ACTIVE_MS, MCP_AGENT_ACTIVITY_KEY, normalizeAgentActivity } from "@entrypoints/core/mcp/protocol";
import type { McpAgentActivity } from "@entrypoints/core/mcp/types";

/** The AI agent's current activity, or null when no agent has sent a request in the last few seconds */
export function useAgentActivity(): McpAgentActivity | null {
  const [activity, setActivity] = useState<McpAgentActivity | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let disposed = false;
    browser.storage.local
      .get(MCP_AGENT_ACTIVITY_KEY)
      .then((stored) => {
        if (!disposed) setActivity(normalizeAgentActivity(stored[MCP_AGENT_ACTIVITY_KEY]));
      })
      .catch((error) => console.error("Failed to read the AI agent activity", error));

    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== "local" || !changes[MCP_AGENT_ACTIVITY_KEY]) return;
      setActivity(normalizeAgentActivity(changes[MCP_AGENT_ACTIVITY_KEY].newValue));
      setNow(Date.now());
    };
    browser.storage.onChanged.addListener(listener);
    return () => {
      disposed = true;
      browser.storage.onChanged.removeListener(listener);
    };
  }, []);

  const remaining = activity ? activity.at + MCP_AGENT_ACTIVE_MS - now : 0;

  // Re-render when the activity runs out, so the indicator goes away without a new storage change
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), remaining);
    return () => clearTimeout(timer);
  }, [remaining]);

  return remaining > 0 ? activity : null;
}
