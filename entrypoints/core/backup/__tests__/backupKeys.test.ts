import { describe, expect, it } from "vitest";

import { HOVER_CARD_STORAGE_KEY } from "@entrypoints/shared/hoverCard/store";
import { HIDE_GIF_LOGO_KEY } from "@entrypoints/core/constants/gifRecording";
import { MCP_BRIDGE_SETTINGS_KEY, MCP_BRIDGE_STATUS_KEY } from "@entrypoints/core/mcp/protocol";
import {
  LEGACY_EVENTS_KEY,
  LOG_CHUNK_PREFIX,
  LOG_HIDDEN_KEY,
} from "@entrypoints/content/modules/PopupContainer/LiveWatch/watchLogStorage";
import { REMEMBERED_VALUES_KEY } from "@entrypoints/content/modules/PopupContainer/LiveWatch/rememberedValues";
import { LIVE_WATCH_REPLAY_KEY } from "@entrypoints/content/modules/PopupContainer/LiveWatch/replaySession";
import {
  EXECUTION_HANDOFF_KEY,
  EXECUTION_SESSION_KEY,
} from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/executionSession";

import {
  classifyKey,
  HOVER_CARD_KEY,
  LIVE_WATCH_HIDDEN_KEY,
  LIVE_WATCH_LEGACY_EVENTS_KEY,
  LIVE_WATCH_LOG_PREFIX,
  LIVE_WATCH_REMEMBERED_KEY,
} from "../backupKeys";
import { BackupGroup } from "../types";

describe("classifyKey", () => {
  it("keeps the repeated keys equal to their owners' constants", () => {
    expect(HOVER_CARD_KEY).toBe(HOVER_CARD_STORAGE_KEY);
    expect(LIVE_WATCH_LOG_PREFIX).toBe(LOG_CHUNK_PREFIX);
    expect(LIVE_WATCH_HIDDEN_KEY).toBe(LOG_HIDDEN_KEY);
    expect(LIVE_WATCH_LEGACY_EVENTS_KEY).toBe(LEGACY_EVENTS_KEY);
    expect(LIVE_WATCH_REMEMBERED_KEY).toBe(REMEMBERED_VALUES_KEY);
  });

  it.each([
    ["APP_STORE_STATE", BackupGroup.SETTINGS],
    ["AUTOMATION_SCENARIO_sc_123", BackupGroup.SETTINGS],
    ["AUTOMATION_SCENARIO_fu_1", BackupGroup.SETTINGS],
    ["AUTOMATION_SCENARIO_automation_server_settings", BackupGroup.SETTINGS],
    ["automationLiveWatch", BackupGroup.SETTINGS],
    ["designTheme.active", BackupGroup.SETTINGS],
    ["hoverCardConfig", BackupGroup.SETTINGS],
    ["notes", BackupGroup.SETTINGS],
    [HIDE_GIF_LOGO_KEY, BackupGroup.SETTINGS],
    ["ELEMENT_DETAILS_PANEL_POSITION", BackupGroup.SETTINGS],
    ["AUTOMATION_SCENARIO_ex_hist_42", BackupGroup.EXECUTION_HISTORY],
    ["automationLiveWatchLog:lx3k2", BackupGroup.LIVE_WATCH_LOG],
    ["automationLiveWatchHidden", BackupGroup.LIVE_WATCH_LOG],
    ["automationLiveWatchRemembered", BackupGroup.LIVE_WATCH_LOG],
    ["CSS_SNAPSHOT_abc", BackupGroup.SNAPSHOTS],
    ["CSS_SNAPSHOTS_LIST", BackupGroup.SNAPSHOTS],
    ["ELEMENT_DETAILS_abc", BackupGroup.SNAPSHOTS],
    ["ELEMENT_DETAILS_LIST", BackupGroup.SNAPSHOTS],
  ])("puts %s in %s", (key, group) => {
    expect(classifyKey(key)).toBe(group);
  });

  it.each([
    MCP_BRIDGE_SETTINGS_KEY,
    MCP_BRIDGE_STATUS_KEY,
    EXECUTION_SESSION_KEY,
    EXECUTION_HANDOFF_KEY,
    LIVE_WATCH_REPLAY_KEY,
    "AUTOMATION_SCENARIO_automation_scenario_editing_state",
    "AUTOMATION_SCENARIO_",
    "automationLiveWatchValues:lx3k2",
    "somethingElse",
  ])("never exports or imports %s", (key) => {
    expect(classifyKey(key)).toBeNull();
  });
});
