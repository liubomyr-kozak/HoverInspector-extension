import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hideExtensionUi } from "../hiddenUi";
import { GifCueMessage, parseGifCueMessage } from "../cueMessages";
import { CUE_HIDE_LIMIT_MS, hideReplayCueForCapture, showReplayCue } from "../cueVisibility";

vi.mock("../client", () => ({ isGifRecordingActive: () => true }));

function mountHost(withShadow: boolean) {
  const host = document.createElement("hover-inspector");
  host.style.display = "block";
  document.body.appendChild(host);
  if (!withShadow) return { host, cue: null, panel: null };
  const root = host.attachShadow({ mode: "open" });
  const body = document.createElement("body");
  const panel = document.createElement("div");
  const cue = document.createElement("div");
  cue.setAttribute("data-hi-replay-cue", "");
  body.append(panel, cue);
  root.appendChild(body);
  return { host, cue, panel };
}

const keepCueStyles = (host: HTMLElement) => host.shadowRoot?.querySelectorAll("style[data-hi-keep-style]") ?? [];

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("hideExtensionUi with keepAnnotations", () => {
  it("keeps an AI agent's annotations together with the cue during a recording", () => {
    const { host } = mountHost(true);
    const restore = hideExtensionUi({ keepReplayCue: true, keepAnnotations: true });
    const [style] = Array.from(keepCueStyles(host));
    expect(style.textContent).toContain(":not([data-hi-replay-cue]):not([data-hi-agent-annotations])");
    restore();
  });

  it("hides the cue but keeps the annotations for a screenshot taken while a recording keeps the cue", () => {
    const { host } = mountHost(true);
    const recording = hideExtensionUi({ keepReplayCue: true, keepAnnotations: true });
    const screenshot = hideExtensionUi({ keepAnnotations: true });
    const styles = Array.from(keepCueStyles(host));
    expect(styles).toHaveLength(2);
    expect(styles[1].textContent).toContain("body > :not([data-hi-agent-annotations]),");
    screenshot();
    expect(keepCueStyles(host)).toHaveLength(1);
    recording();
    expect(keepCueStyles(host)).toHaveLength(0);
    expect(host.style.display).toBe("block");
  });
});

describe("hideExtensionUi with keepReplayCue", () => {
  it("leaves the host on screen and hides the rest of its shadow root, except the cue, by one stylesheet", () => {
    const { host } = mountHost(true);
    const restore = hideExtensionUi({ keepReplayCue: true });
    expect(host.style.display).toBe("block");
    const styles = keepCueStyles(host);
    expect(styles).toHaveLength(1);
    expect(styles[0].textContent).toContain(":not([data-hi-replay-cue])");
    restore();
    expect(keepCueStyles(host)).toHaveLength(0);
  });

  it("adds the stylesheet once for nested calls, and only the call that added it removes it", () => {
    const { host } = mountHost(true);
    const outer = hideExtensionUi({ keepReplayCue: true });
    const inner = hideExtensionUi({ keepReplayCue: true });
    expect(keepCueStyles(host)).toHaveLength(1);
    inner();
    expect(keepCueStyles(host)).toHaveLength(1);
    outer();
    expect(keepCueStyles(host)).toHaveLength(0);
  });

  it("hides the whole host when it has no shadow root to keep the cue in", () => {
    const { host } = mountHost(false);
    const restore = hideExtensionUi({ keepReplayCue: true });
    expect(host.style.display).toBe("none");
    restore();
    expect(host.style.display).toBe("block");
  });
});

describe("the live cue around one screenshot", () => {
  beforeEach(() => vi.useFakeTimers());

  it("is hidden for the screenshot and back after it", async () => {
    const { cue } = mountHost(true);
    const hidden = hideReplayCueForCapture();
    expect(cue?.style.getPropertyValue("display")).toBe("none");
    await vi.advanceTimersByTimeAsync(300);
    await hidden;
    showReplayCue();
    expect(cue?.style.getPropertyValue("display")).toBe("");
  });

  it("comes back by itself when the end of the screenshot never arrives", async () => {
    const { cue } = mountHost(true);
    void hideReplayCueForCapture();
    await vi.advanceTimersByTimeAsync(CUE_HIDE_LIMIT_MS + 10);
    expect(cue?.style.getPropertyValue("display")).toBe("");
  });

  it("does nothing when there is no cue on the page", async () => {
    mountHost(true).cue?.remove();
    await expect(hideReplayCueForCapture()).resolves.toBeUndefined();
  });
});

describe("parseGifCueMessage", () => {
  it("accepts the two cue messages and nothing else", () => {
    expect(parseGifCueMessage({ type: GifCueMessage.HIDE })).toBe(GifCueMessage.HIDE);
    expect(parseGifCueMessage({ type: GifCueMessage.SHOW })).toBe(GifCueMessage.SHOW);
    expect(parseGifCueMessage({ type: "gifRecordingFrame" })).toBeNull();
    expect(parseGifCueMessage("gifRecordingCueHide")).toBeNull();
    expect(parseGifCueMessage(null)).toBeNull();
  });
});
