import type { AnnotationPoint, AnnotationRect, AnnotationSize } from "./types";

/** The box is drawn this far outside the element, so its border never covers the element's own edge */
export const BOX_OFFSET = 3;
/** Space between a box and its label */
const LABEL_GAP = 4;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** The box drawn around an element's rectangle */
export const boxAround = (rect: AnnotationRect): AnnotationRect => ({
  x: rect.x - BOX_OFFSET,
  y: rect.y - BOX_OFFSET,
  width: rect.width + BOX_OFFSET * 2,
  height: rect.height + BOX_OFFSET * 2,
});

/**
 * Where a box's label goes: above the box, else below it, else inside its top edge (an element as tall as the
 * viewport). It always stays in the viewport, so a screenshot shows it.
 */
export function placeBoxLabel(box: AnnotationRect, label: AnnotationSize, viewport: AnnotationSize): AnnotationPoint {
  const above = box.y - label.height - LABEL_GAP;
  const below = box.y + box.height + LABEL_GAP;
  let y: number;
  if (above >= 0) y = above;
  else if (below + label.height <= viewport.height) y = below;
  else y = Math.max(box.y, 0) + LABEL_GAP;
  return {
    x: clamp(box.x, 0, viewport.width - label.width),
    y: clamp(y, 0, viewport.height - label.height),
  };
}

/** A label pinned to a point starts there, moved back into the viewport when it would leave it */
export const placePointLabel = (point: AnnotationPoint, label: AnnotationSize, viewport: AnnotationSize): AnnotationPoint => ({
  x: clamp(point.x, 0, viewport.width - label.width),
  y: clamp(point.y, 0, viewport.height - label.height),
});

/** Whether any part of the rectangle is on screen */
export const isInViewport = (rect: AnnotationRect, viewport: AnnotationSize): boolean =>
  rect.width > 0 &&
  rect.height > 0 &&
  rect.x < viewport.width &&
  rect.y < viewport.height &&
  rect.x + rect.width > 0 &&
  rect.y + rect.height > 0;

/** How far from the element an automatic arrow starts */
export const ARROW_REACH = 72;

/** The point of a box closest to `from`: an arrow from there ends on the box's edge (or inside, from inside) */
export const closestPointOn = (box: AnnotationRect, from: AnnotationPoint): AnnotationPoint => ({
  x: clamp(from.x, box.x, box.x + box.width),
  y: clamp(from.y, box.y, box.y + box.height),
});

/**
 * Where an automatic arrow to a box starts: diagonally above it, or below when there is no room above, on the
 * side with more room, and always inside the viewport
 */
export function arrowTail(box: AnnotationRect, viewport: AnnotationSize): AnnotationPoint {
  const above = box.y - ARROW_REACH >= 0;
  const below = box.y + box.height + ARROW_REACH <= viewport.height;
  const centerX = box.x + box.width / 2;
  const leftward = centerX > viewport.width / 2;
  const y = above || !below ? box.y - ARROW_REACH : box.y + box.height + ARROW_REACH;
  const x = leftward ? box.x - ARROW_REACH : box.x + box.width + ARROW_REACH;
  return { x: clamp(x, 0, viewport.width), y: clamp(y, 0, viewport.height) };
}

/** A label at an arrow's tail: centred on it, on the far side from the tip, inside the viewport */
export function placeTailLabel(
  tail: AnnotationPoint,
  tip: AnnotationPoint,
  label: AnnotationSize,
  viewport: AnnotationSize,
): AnnotationPoint {
  const gap = 4;
  const y = tip.y >= tail.y ? tail.y - label.height - gap : tail.y + gap;
  return {
    x: clamp(tail.x - label.width / 2, 0, viewport.width - label.width),
    y: clamp(y, 0, viewport.height - label.height),
  };
}

/** "320 × 48": an element's size in CSS pixels, rounded like DevTools shows it */
export const formatSize = (rect: { width: number; height: number }) =>
  `${Math.round(rect.width * 100) / 100} × ${Math.round(rect.height * 100) / 100}`;
