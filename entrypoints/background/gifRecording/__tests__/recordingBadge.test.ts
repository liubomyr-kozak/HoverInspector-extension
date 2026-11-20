import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { action, sendMessage, requestStopForTab } = vi.hoisted(() => ({
  action: {
    setBadgeBackgroundColor: vi.fn(),
    setBadgeTextColor: vi.fn(),
    setBadgeText: vi.fn(),
    setTitle: vi.fn(),
    getBadgeText: vi.fn<(details: { tabId: number }) => Promise<string>>(),
  },
  sendMessage: vi.fn<(...args: unknown[]) => Promise<{ handled: boolean }>>(),
  requestStopForTab: vi.fn<(tabId: number) => Promise<{ alreadyRequested: boolean } | null>>(),
}));

vi.mock("wxt/browser", () => ({ browser: { action, runtime: { getManifest: () => ({ name: "Hover inspector" }) } } }));
vi.mock("@entrypoints/features/extension/messaging", () => ({ sendMessage }));
vi.mock("../stopRequest", () => ({ requestStopForTab }));

import { RECORDING_BADGE_TITLE, setRecordingBadge, STOP_ANSWER_TIMEOUT_MS, stopRecordingFromToolbar } from "../recordingBadge";

const cleared = () => expect(action.setBadgeText).toHaveBeenCalledWith({ tabId: 7, text: "" });

describe("the REC badge", () => {
  beforeEach(() => {
    action.getBadgeText.mockResolvedValue("REC");
    // No stored recording: the hint before a start, or a mark left over
    requestStopForTab.mockResolvedValue(null);
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.useRealTimers();
  });

  it("marks one tab and takes the mark off again", async () => {
    await setRecordingBadge(7, true);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 7, text: "REC" });
    expect(action.setTitle).toHaveBeenLastCalledWith({ tabId: 7, title: RECORDING_BADGE_TITLE });
    await setRecordingBadge(7, false);
    cleared();
    expect(action.setTitle).toHaveBeenLastCalledWith({ tabId: 7, title: "Hover inspector" });
  });

  it("leaves the click alone in a tab that is not marked and has no recording", async () => {
    action.getBadgeText.mockResolvedValue("");
    await expect(stopRecordingFromToolbar(7, true)).resolves.toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("uses the click as Stop when the tab takes it, and keeps the mark until the page reports", async () => {
    sendMessage.mockResolvedValue({ handled: true });
    await expect(stopRecordingFromToolbar(7, true)).resolves.toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(expect.any(String), null, { tabId: 7, frameId: 0 });
    expect(action.setBadgeText).not.toHaveBeenCalled();
  });

  it("hands the click back and removes the mark when the tab records nothing", async () => {
    sendMessage.mockResolvedValue({ handled: false });
    await expect(stopRecordingFromToolbar(7, true)).resolves.toBe(false);
    cleared();
  });

  it("does the same when the content script cannot be reached", async () => {
    sendMessage.mockRejectedValue(new Error("Could not establish connection"));
    await expect(stopRecordingFromToolbar(7, true)).resolves.toBe(false);
    cleared();
  });

  it("does the same when the tab never answers", async () => {
    vi.useFakeTimers();
    sendMessage.mockReturnValue(new Promise(() => undefined));
    const used = stopRecordingFromToolbar(7, true);
    await vi.advanceTimersByTimeAsync(STOP_ANSWER_TIMEOUT_MS);
    await expect(used).resolves.toBe(false);
    cleared();
  });
});

describe("a click while the tab has a recording that no page can stop right now", () => {
  beforeEach(() => {
    // After a navigation: the browser dropped the badge and the new page has not taken the recording over
    action.getBadgeText.mockResolvedValue("");
    requestStopForTab.mockResolvedValue({ alreadyRequested: false });
    sendMessage.mockResolvedValue({ handled: false });
  });
  afterEach(() => vi.resetAllMocks());

  it("is used as the Stop: the extension is not turned off", async () => {
    await expect(stopRecordingFromToolbar(7, true)).resolves.toBe(true);
    sendMessage.mockRejectedValue(new Error("Could not establish connection"));
    await expect(stopRecordingFromToolbar(7, true)).resolves.toBe(true);
  });

  it("stores the request before it asks the page", async () => {
    await stopRecordingFromToolbar(7, true);
    expect(requestStopForTab.mock.invocationCallOrder[0]).toBeLessThan(sendMessage.mock.invocationCallOrder[0]);
  });

  it("is handled as usual the second time, so the user is never trapped", async () => {
    requestStopForTab.mockResolvedValue({ alreadyRequested: true });
    await expect(stopRecordingFromToolbar(7, true)).resolves.toBe(false);
  });

  it("still turns the extension on in a tab where it is off", async () => {
    await expect(stopRecordingFromToolbar(7, false)).resolves.toBe(false);
  });
});
