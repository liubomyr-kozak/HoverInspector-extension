import { GIFEncoder, quantize } from "gifenc";
import {
  getFrameScale,
  getOutputSize,
  getOverlayScale,
} from "@entrypoints/shared/gifRecording/geometry";
import { buildPlanSteps, planGifTimeline } from "@entrypoints/shared/gifRecording/framePlan";
import { GifCueStyle, type GifRecordingMode } from "@entrypoints/shared/gifRecording/types";
import { CUE_PALETTE_COLORS, drawCue, drawWatermark } from "./cueDrawing";
import type { StoredFrame } from "./frameStore";
import { readHideGifLogo } from "./hideLogoPreference";
import { createPaletteMapper, withReservedColors } from "./paletteMapping";

/**
 * Builds the GIF of a session: the captured frames get the cursor, click ring and "Clicked" label drawn on
 * them (the same look as the live replay cue), the Hover Inspector logo in the corner (unless "Hide logo on
 * GIFs and screenshots" is on), and the real-time timeline of the shared frame plan. Runs in the service worker: OffscreenCanvas and createImageBitmap, no DOM.
 */

const MAX_PALETTE_COLORS = 256;

function sameImage(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
/** The 32 px icon: it is drawn at 16 px, so it stays crisp */
const WATERMARK_PATH = "icon/32.png";

/** The logo for the corner of a GIF or an AI agent's screenshot; null when it cannot be loaded */
export async function loadWatermark(): Promise<ImageBitmap | null> {
  try {
    const response = await fetch(chrome.runtime.getURL(WATERMARK_PATH));
    return await createImageBitmap(await response.blob());
  } catch (error) {
    console.warn("Hover Inspector: the logo could not be loaded", error);
    return null;
  }
}

/** Returns the GIF bytes, or null when there are no frames */
export async function composeGif(
  mode: GifRecordingMode,
  frames: StoredFrame[],
  style: GifCueStyle = GifCueStyle.POINTER,
): Promise<Uint8Array | null> {
  const timeline = frames.map(({ meta }) => ({ kind: meta.kind, cueKind: meta.cueKind, point: meta.point, capturedAt: meta.capturedAt }));
  // Every frame is shown for its real time; the cursor's travel and clicks are drawn over the frames of actions
  const plan = planGifTimeline(timeline, buildPlanSteps(timeline, mode), style);
  if (plan.length === 0) return null;

  const first = frames[plan[0].frame].meta;
  const { width, height } = getOutputSize(first.imageWidth, first.imageHeight);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No 2D canvas in the service worker");
  // The frame is normally drawn 1:1; a capture wider than GIF_MAX_WIDTH is scaled down with high-quality resampling
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Read when the GIF is built, so a changed setting applies to the next recording without any message
  const logo = (await readHideGifLogo()) ? null : await loadWatermark();
  const gif = GIFEncoder();
  const bounds = { width, height };

  let pending: { rgba: Uint8ClampedArray; delay: number } | null = null;
  const mapToPalette = createPaletteMapper();
  // A palette per frame (256 colours, exact nearest colour, no dithering) keeps flat UI colours and text clean
  const flush = () => {
    if (!pending) return;
    const palette = withReservedColors(
      quantize(pending.rgba, MAX_PALETTE_COLORS - CUE_PALETTE_COLORS.length, { format: "rgb565" }),
      CUE_PALETTE_COLORS,
    );
    gif.writeFrame(mapToPalette(pending.rgba, palette), width, height, { palette, delay: pending.delay });
    pending = null;
  };

  let loaded: { index: number; bitmap: ImageBitmap } | null = null;
  try {
    for (const item of plan) {
      if (!loaded || loaded.index !== item.frame) {
        loaded?.bitmap.close();
        loaded = { index: item.frame, bitmap: await createImageBitmap(frames[item.frame].image) };
      }
      const meta = frames[item.frame].meta;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(loaded.bitmap, 0, 0, width, height);

      // The frame is stretched to the GIF size, so one CSS pixel of the page is this many GIF pixels
      const frameScale = getFrameScale(width, meta.viewport.width);
      const unit = getOverlayScale(frameScale);
      if (item.cursor) {
        const tip = { x: item.cursor.point.x * frameScale, y: item.cursor.point.y * frameScale };
        drawCue(ctx, item, tip, unit, bounds);
      }
      if (logo) drawWatermark(ctx, logo, bounds, unit);

      const rgba = ctx.getImageData(0, 0, width, height).data;
      // An identical picture (a hold after the cursor stopped, a page that did not change) just lasts longer
      if (pending && sameImage(pending.rgba, rgba)) {
        pending.delay += item.delayMs;
        continue;
      }
      flush();
      pending = { rgba, delay: item.delayMs };
    }
    flush();
  } finally {
    loaded?.bitmap.close();
    logo?.close();
  }
  gif.finish();
  return gif.bytes();
}

/** base64 of the bytes; String.fromCharCode gets the bytes in chunks to stay within the call stack */
export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  return btoa(binary);
}
