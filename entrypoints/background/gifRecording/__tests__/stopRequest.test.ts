import { afterEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  listSessions: vi.fn(),
  saveSession: vi.fn(),
  playback: vi.fn(),
  handoff: vi.fn(),
}));

vi.mock("../frameStore", () => ({
  listSessions: store.listSessions,
  saveSession: store.saveSession,
  STALE_SESSION_MS: 60 * 60 * 1000,
}));
vi.mock("../capture", () => ({ enqueueCapture: (job: () => unknown) => Promise.resolve().then(job) }));
vi.mock("@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/executionSession", () => ({
  loadExecutionSession: store.playback,
  loadExecutionHandoff: store.handoff,
  getSessionOwner: (session: { tabId: number }, handoff?: { toTabId: number } | null) => handoff?.toTabId ?? session.tabId,
}));

import { requestStopForTab } from "../stopRequest";

const session = (extra: object = {}) => ({ id: "abcd-1234-efgh", mode: "manual", tabId: 7, createdAt: Date.now(), ...extra });

describe("requestStopForTab", () => {
  afterEach(() => vi.resetAllMocks());

  it("notes the request on the recording of the tab", async () => {
    store.listSessions.mockResolvedValue([session(), session({ id: "other-session", tabId: 8 })]);
    await expect(requestStopForTab(7)).resolves.toEqual({ alreadyRequested: false });
    expect(store.saveSession).toHaveBeenCalledTimes(1);
    expect(store.saveSession).toHaveBeenCalledWith(expect.objectContaining({ tabId: 7, stopRequested: true }));
  });

  it("says when the request was already waiting", async () => {
    store.listSessions.mockResolvedValue([session({ stopRequested: true })]);
    await expect(requestStopForTab(7)).resolves.toEqual({ alreadyRequested: true });
    expect(store.saveSession).not.toHaveBeenCalled();
  });

  it("finds nothing for a tab without a recording, or with an abandoned one only", async () => {
    store.listSessions.mockResolvedValue([session({ createdAt: Date.now() - 2 * 60 * 60 * 1000 })]);
    await expect(requestStopForTab(7)).resolves.toBeNull();
    await expect(requestStopForTab(9)).resolves.toBeNull();
  });

  it("follows a scenario that was handed over to another tab", async () => {
    store.listSessions.mockResolvedValue([session({ mode: "scenario" })]);
    store.playback.mockResolvedValue({ recordingId: "abcd-1234-efgh", tabId: 7 });
    store.handoff.mockResolvedValue({ toTabId: 12 });
    await expect(requestStopForTab(7)).resolves.toBeNull();
    await expect(requestStopForTab(12)).resolves.toEqual({ alreadyRequested: false });
  });
});
