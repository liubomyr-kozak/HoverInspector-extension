/**
 * Screenshots of a tab for GIF frames. Every capture job runs one after another. chrome.tabs.captureVisibleTab
 * allows about two calls per second, so its calls keep a pause between them; the debugger path has no such quota.
 */

import { captureWithDebugger, debuggerUsableFor } from "./debuggerCapture";

/** A little above the 500 ms the API's quota implies, so a call is never refused */
const MIN_CAPTURE_INTERVAL_MS = 550;
/** One more try after a failed capture (the quota error is transient) */
const RETRY_DELAY_MS = 700;

let queue: Promise<unknown> = Promise.resolve();
let lastCaptureAt = 0;

/** Runs the jobs of all sessions in order; a failing job does not stop the ones after it */
export function enqueueCapture<T>(job: () => Promise<T>): Promise<T> {
  const result = queue.then(job, job);
  queue = result.catch(() => undefined);
  return result;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface TabImage {
  image: Blob;
  width: number;
  height: number;
}

export type CaptureOutcome = { image: TabImage } | { skipped: "tab-in-background" };

/** Runs around the screenshot itself, after the pause the API's quota needs, so the page is changed for as short a time as possible */
export interface CaptureHooks {
  before: () => Promise<void>;
  after: () => Promise<void>;
}

/** Turns the screenshot into the Blob and pixel size the frame store keeps */
async function toTabImage(dataUrl: string): Promise<TabImage> {
  const image = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(image);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return { image, ...size };
}

async function captureVisible(windowId: number, hooks?: CaptureHooks): Promise<TabImage> {
  const wait = lastCaptureAt + MIN_CAPTURE_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  await hooks?.before();
  let dataUrl: string;
  try {
    lastCaptureAt = Date.now();
    // PNG: JPEG blurs small text, and the GIF palette is built from these pixels
    dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  } finally {
    await hooks?.after();
  }
  return toTabImage(dataUrl);
}

/** The debugger has no call quota: only the cue hooks run around it */
async function captureThroughDebugger(tabId: number, hooks?: CaptureHooks): Promise<TabImage> {
  await hooks?.before();
  let dataUrl: string;
  try {
    dataUrl = await captureWithDebugger(tabId);
  } finally {
    await hooks?.after();
  }
  return toTabImage(dataUrl);
}

/**
 * The visible part of the tab as an image. With the "debugger" permission any tab is captured, in front or not.
 * Without it only the active tab of its window can be: for another tab the outcome is "skipped", because switching
 * to it would steal the user's focus. A failed capture is tried once more, then the error is thrown. Call it inside
 * enqueueCapture.
 */
export async function captureTabImage(tabId: number, hooks?: CaptureHooks): Promise<CaptureOutcome> {
  const once = async (): Promise<CaptureOutcome> => {
    if (await debuggerUsableFor(tabId)) {
      try {
        return { image: await captureThroughDebugger(tabId, hooks) };
      } catch (error) {
        // Another debugger may hold the tab (DevTools of another extension): the visible-tab capture still works
        console.warn("GIF recording: debugger capture failed, using the visible-tab capture", error);
      }
    }
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active) return { skipped: "tab-in-background" };
    return { image: await captureVisible(tab.windowId, hooks) };
  };
  try {
    return await once();
  } catch (error) {
    console.warn("GIF recording: capture failed, trying once more", error);
    await sleep(RETRY_DELAY_MS);
    return once();
  }
}
