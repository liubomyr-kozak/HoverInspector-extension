import type { ScreenshotUiHidden } from "@entrypoints/core/mcp/types";
import { hideExtensionUi } from "@entrypoints/shared/gifRecording/hiddenUi";
import { waitForPaint } from "@entrypoints/shared/gifRecording/waitForPaint";

import { layoutAnnotations } from "./annotations";

/**
 * take_screenshot hides the extension's UI the way a GIF frame does (panel, launcher, replay pointer, page
 * highlights), keeping only an AI agent's annotations. The background asks for the restore right after the
 * capture; the UI also comes back by itself if that message never arrives.
 */
const RESTORE_LIMIT_MS = 5000;

let pending: { restore: () => void; timer: ReturnType<typeof setTimeout> } | null = null;

export function restoreUiAfterScreenshot() {
  if (!pending) return { restored: false };
  clearTimeout(pending.timer);
  pending.restore();
  pending = null;
  return { restored: true };
}

export async function hideUiForScreenshot(): Promise<ScreenshotUiHidden> {
  // A screenshot whose restore never came: put that back first, so hides never pile up
  restoreUiAfterScreenshot();
  layoutAnnotations();
  pending = { restore: hideExtensionUi({ keepAnnotations: true }), timer: setTimeout(restoreUiAfterScreenshot, RESTORE_LIMIT_MS) };
  await waitForPaint();
  return { hidden: true, viewportWidth: window.innerWidth };
}
