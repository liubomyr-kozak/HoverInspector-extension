import { CLICK_LABEL_OFFSET } from "./visual";
import type { GifPoint, GifViewport } from "./types";

/**
 * GIFs are never wider than this; taller pages scale by the same factor. It fits a 2x capture of a 1440 px
 * viewport as is, so small text keeps every captured pixel.
 */
export const GIF_MAX_WIDTH = 2880;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Smooth start and end, like the live pointer's `ease-in-out` */
export function easeInOut(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function lerpPoint(from: GifPoint, to: GifPoint, t: number): GifPoint {
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

/**
 * Pixels of the frame image per CSS pixel of the viewport. It is the image width divided by the viewport
 * width, which covers the device pixel ratio and the browser zoom at once.
 */
export function getFrameScale(imageWidth: number, viewportWidth: number): number {
  return viewportWidth > 0 ? imageWidth / viewportWidth : 1;
}

/**
 * The GIF size for a frame image: the capture's own size (so nothing is resampled and a viewer that enlarges
 * the GIF still has sharp text), only scaled down when it is wider than GIF_MAX_WIDTH.
 */
export function getOutputSize(imageWidth: number, imageHeight: number): { width: number; height: number } {
  const width = Math.max(1, Math.round(Math.min(imageWidth, GIF_MAX_WIDTH)));
  return { width, height: Math.max(1, Math.round(imageHeight * (width / imageWidth))) };
}

/**
 * Where the "Clicked" pill goes: right of and below the cursor tip, flipped to the left or above when it would
 * leave the viewport. The point, the label size and the result share one unit; `unit` is the size of one CSS pixel
 * of the cue in that unit (1 on the page, the overlay scale in a GIF).
 */
export function getLabelPosition(
  point: GifPoint,
  label: { width: number; height: number },
  viewport: GifViewport,
  unit = 1,
): GifPoint {
  const offsetX = CLICK_LABEL_OFFSET.x * unit;
  const offsetY = CLICK_LABEL_OFFSET.y * unit;
  const fitsRight = point.x + offsetX + label.width <= viewport.width;
  const fitsBelow = point.y + offsetY + label.height <= viewport.height;
  const x = fitsRight ? point.x + offsetX : point.x - offsetX - label.width;
  const y = fitsBelow ? point.y + offsetY : point.y - offsetY - label.height;
  return { x: Math.max(0, x), y: Math.max(0, y) };
}

/** A page scaled down to the GIF would make the cursor tiny: the overlay never shrinks below this factor */
const MIN_OVERLAY_SCALE = 0.9;

/** Size of one CSS pixel of the cue in the GIF, given the page's pixels-per-CSS-pixel scale */
export const getOverlayScale = (frameScale: number) => Math.max(frameScale, MIN_OVERLAY_SCALE);

/** The click ring grows from 30% to 150% of its size and fades, like the live ring; the GIF shows 4 stages of it */
export function getRingStyle(progress: number): { scale: number; alpha: number } {
  const t = clamp(progress, 0, 1);
  return { scale: 0.3 + 1.2 * t, alpha: 0.95 - 0.7 * t };
}
