export interface CuePoint {
  x: number;
  y: number;
}

/** The part of a DOMRect the cue needs, so tests do not have to build a real one */
export interface CueRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface CueViewport {
  width: number;
  height: number;
}

/** The pointer travels between 250 and 350 ms, longer for longer distances */
export const TRAVEL_MIN_MS = 250;
export const TRAVEL_MAX_MS = 350;
/** Pixels of distance that add one millisecond to the minimum travel time */
const TRAVEL_PX_PER_MS = 10;
/** The first pointer of a run fades in at its point: long enough to be seen before the click */
export const APPEAR_MS = 150;
/** Moves shorter than this are not worth animating (consecutive steps on the same field) */
const SAME_POINT_PX = 2;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * The point a user would click: the centre of the part of the element that is on screen, so a tall element
 * that sticks out of the viewport is not pointed at outside it. An element fully outside the viewport
 * gets the nearest point on screen.
 */
export function getCuePoint(rect: CueRect, viewport: CueViewport): CuePoint {
  const left = Math.max(rect.left, 0);
  const top = Math.max(rect.top, 0);
  const right = Math.min(rect.right, viewport.width);
  const bottom = Math.min(rect.bottom, viewport.height);
  const visible = left <= right && top <= bottom;
  const x = visible ? (left + right) / 2 : (rect.left + rect.right) / 2;
  const y = visible ? (top + bottom) / 2 : (rect.top + rect.bottom) / 2;
  return {
    x: Math.round(clamp(x, 0, viewport.width)),
    y: Math.round(clamp(y, 0, viewport.height)),
  };
}

/**
 * How long the step waits for the pointer before it acts, so the cue matches what happens on the page.
 * No previous point: the pointer just appears. Reduced motion: nothing to wait for.
 */
export function getTravelDuration(from: CuePoint | null, to: CuePoint, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  if (!from) return APPEAR_MS;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (distance < SAME_POINT_PX) return 0;
  return Math.round(clamp(TRAVEL_MIN_MS + distance / TRAVEL_PX_PER_MS, TRAVEL_MIN_MS, TRAVEL_MAX_MS));
}
