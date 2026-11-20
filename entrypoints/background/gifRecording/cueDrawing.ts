import { getLabelPosition, getRingStyle } from "@entrypoints/shared/gifRecording/geometry";
import type { PlannedFrame } from "@entrypoints/shared/gifRecording/framePlan";
import type { GifPoint } from "@entrypoints/shared/gifRecording/types";
import {
  CLICK_LABEL_BACKGROUND,
  CLICK_LABEL_COLOR,
  CLICK_LABEL_FONT_SIZE,
  CLICK_LABEL_FONT_WEIGHT,
  CLICK_LABEL_PADDING,
  CLICK_LABEL_TEXT,
  CLICK_RING_BORDER,
  CLICK_RING_SIZE,
  CUE_COLOR,
  CUE_RING_FILL,
  CURSOR_ARROW_PATH,
  CURSOR_BODY_STROKE_WIDTH,
  CURSOR_SHADOW,
  WATERMARK_MARGIN,
  WATERMARK_OPACITY,
  WATERMARK_SIZE,
} from "@entrypoints/shared/gifRecording/visual";
import { tokens } from "@entrypoints/shared/styles/tokens";

/** Canvas drawing of the replay cue on a GIF frame; the service worker and the tests both use it */
export type Context2D = OffscreenCanvasRenderingContext2D;

function drawRing(ctx: Context2D, center: GifPoint, progress: number, unit: number) {
  const { scale, alpha } = getRingStyle(progress);
  const radius = (CLICK_RING_SIZE / 2) * scale * unit;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = CUE_RING_FILL;
  ctx.fill();
  ctx.lineWidth = CLICK_RING_BORDER * unit;
  ctx.strokeStyle = CUE_COLOR;
  ctx.stroke();
  ctx.restore();
}

/** Width of the white outline around the arrow, in CSS pixels */
const CURSOR_OUTLINE_WIDTH = 1.5;

/** Colours the cue is drawn with: the palette keeps them exactly, so a few cursor pixels are never merged into the page */
export const CUE_PALETTE_COLORS = [CUE_COLOR, tokens.color.surface, CUE_RING_FILL];

function drawCursor(ctx: Context2D, tip: GifPoint, alpha: number, unit: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(tip.x, tip.y);
  ctx.scale(unit, unit);
  ctx.lineJoin = "round";
  const arrow = new Path2D(CURSOR_ARROW_PATH);
  ctx.shadowColor = CURSOR_SHADOW;
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  // A white outline keeps the blue arrow visible on dark pages and on blue buttons, where blue alone vanishes
  ctx.lineWidth = CURSOR_BODY_STROKE_WIDTH + CURSOR_OUTLINE_WIDTH * 2;
  ctx.strokeStyle = tokens.color.surface;
  ctx.stroke(arrow);
  ctx.shadowColor = "transparent";
  ctx.lineWidth = CURSOR_BODY_STROKE_WIDTH;
  ctx.strokeStyle = CUE_COLOR;
  ctx.fillStyle = CUE_COLOR;
  ctx.stroke(arrow);
  ctx.fill(arrow);
  ctx.restore();
}

function drawLabel(ctx: Context2D, tip: GifPoint, unit: number, bounds: { width: number; height: number }) {
  ctx.save();
  const fontSize = CLICK_LABEL_FONT_SIZE * unit;
  ctx.font = `${CLICK_LABEL_FONT_WEIGHT} ${fontSize}px ${tokens.font.family}`;
  ctx.textBaseline = "middle";
  const width = ctx.measureText(CLICK_LABEL_TEXT).width + CLICK_LABEL_PADDING.x * 2 * unit;
  // 1.2 is the line height of the live label
  const height = fontSize * 1.2 + CLICK_LABEL_PADDING.y * 2 * unit;
  const position = getLabelPosition(tip, { width, height }, bounds, unit);
  ctx.beginPath();
  // Fully rounded: the pill's ends are half circles
  ctx.roundRect(position.x, position.y, width, height, height / 2);
  ctx.shadowColor = CURSOR_SHADOW;
  ctx.shadowBlur = 3 * unit;
  ctx.shadowOffsetY = unit;
  ctx.fillStyle = CLICK_LABEL_BACKGROUND;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = CLICK_LABEL_COLOR;
  ctx.fillText(CLICK_LABEL_TEXT, position.x + CLICK_LABEL_PADDING.x * unit, position.y + height / 2 + unit * 0.3);
  ctx.restore();
}

/** The logo is WATERMARK_SIZE CSS pixels wide in the corner; `unit` is the size of a CSS pixel in the GIF */
export function drawWatermark(ctx: Context2D, logo: ImageBitmap, bounds: { width: number; height: number }, unit: number) {
  const size = Math.max(8, Math.round(WATERMARK_SIZE * unit));
  const margin = Math.max(4, Math.round(WATERMARK_MARGIN * unit));
  ctx.save();
  ctx.globalAlpha = WATERMARK_OPACITY;
  ctx.drawImage(logo, bounds.width - size - margin, bounds.height - size - margin, size, size);
  ctx.restore();
}

/**
 * Draws the cue of one planned frame in the live cue's order: the click ring at the bottom, the cursor over it
 * (so the ring never hides the arrow tip), the "Clicked" pill on top. `tip` and `unit` are in GIF pixels.
 */
export function drawCue(
  ctx: Context2D,
  item: Pick<PlannedFrame, "cursor" | "ringProgress" | "label">,
  tip: GifPoint,
  unit: number,
  bounds: { width: number; height: number },
) {
  if (!item.cursor) return;
  if (item.ringProgress !== null) drawRing(ctx, tip, item.ringProgress, unit);
  // A video-style GIF has the ripple only: its cursor is fully transparent
  if (item.cursor.alpha > 0) drawCursor(ctx, tip, item.cursor.alpha, unit);
  if (item.label) drawLabel(ctx, tip, unit, bounds);
}

