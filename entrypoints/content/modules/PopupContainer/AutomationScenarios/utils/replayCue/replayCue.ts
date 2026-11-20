import { ZINDEX_REPLAY_CUE } from "@entrypoints/shared/constant/zIndex";
import { tokens } from "@entrypoints/shared/styles/tokens";
import { shadowBody } from "@entrypoints/shared/utils/shadowBody";
import { getLabelPosition } from "@entrypoints/shared/gifRecording/geometry";
import {
  CLICK_LABEL_BACKGROUND,
  CLICK_LABEL_COLOR,
  CLICK_LABEL_FONT_SIZE,
  CLICK_LABEL_FONT_WEIGHT,
  CLICK_LABEL_MS,
  CLICK_LABEL_PADDING,
  CLICK_LABEL_TEXT,
  CLICK_RING_BORDER,
  CLICK_RING_MS,
  CLICK_RING_SIZE,
  CURSOR_ARROW_PATH,
  CURSOR_BODY_STROKE_WIDTH,
  CURSOR_SHADOW,
  CURSOR_SIZE,
} from "@entrypoints/shared/gifRecording/visual";
import { type CuePoint, type CueRect, getCuePoint, getTravelDuration } from "./replayCueGeometry";

/**
 * Imperative replay cue: one pointer (plus short-lived click pulses) living in the extension's shadow root.
 * It is plain DOM and the Web Animations API, not React: it is driven from the step executors (sagas),
 * which run outside any component, and needs no stylesheet, so nothing is ever added to the host page.
 */

const PULSE_MS = CLICK_RING_MS;
const FADE_MS = 200;
/** The pointer stays this long after the last step, so the next step can travel from it */
const LINGER_MS = 1200;
const LINGER_REDUCED_MS = 500;
const POINTER_SIZE = CURSOR_SIZE;
const PULSE_SIZE = CLICK_RING_SIZE;
const DOT_SIZE = 14;
const ARROW_PATH = CURSOR_ARROW_PATH;
const SVG_NS = "http://www.w3.org/2000/svg";

interface CueNodes {
  root: HTMLElement;
  /** Moves with the point; the arrow, the dot and the pulses are positioned relative to it */
  pointer: HTMLElement;
  arrow: SVGElement;
  dot: HTMLElement;
}

// The "Clicked" label of the latest click; removed with its timer when the cue is dismissed
let labelTimer: ReturnType<typeof setTimeout> | undefined;

let nodes: CueNodes | null = null;
let lastPoint: CuePoint | null = null;
let lingerTimer: ReturnType<typeof setTimeout> | undefined;

const prefersReducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const translate = (point: CuePoint) => `translate(${point.x}px, ${point.y}px)`;

function createNodes(): CueNodes {
  const root = document.createElement("div");
  root.setAttribute("data-hi-replay-cue", "");
  Object.assign(root.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: String(ZINDEX_REPLAY_CUE), overflow: "hidden" });

  const pointer = document.createElement("div");
  Object.assign(pointer.style, { position: "absolute", left: "0", top: "0", width: "0", height: "0" });

  const arrow = document.createElementNS(SVG_NS, "svg");
  arrow.setAttribute("width", String(POINTER_SIZE.width));
  arrow.setAttribute("height", String(POINTER_SIZE.height));
  arrow.setAttribute("aria-hidden", "true");
  arrow.style.position = "absolute";
  arrow.style.overflow = "visible";
  arrow.style.filter = `drop-shadow(0 1px 1.5px ${CURSOR_SHADOW})`;
  // One colour: the stroke only rounds the corners of the filled arrow
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ARROW_PATH);
  path.setAttribute("fill", tokens.color.primary);
  path.setAttribute("stroke", tokens.color.primary);
  path.setAttribute("stroke-width", String(CURSOR_BODY_STROKE_WIDTH));
  path.setAttribute("stroke-linejoin", "round");
  arrow.appendChild(path);

  const dot = document.createElement("div");
  Object.assign(dot.style, {
    position: "absolute",
    left: `${-DOT_SIZE / 2}px`,
    top: `${-DOT_SIZE / 2}px`,
    width: `${DOT_SIZE}px`,
    height: `${DOT_SIZE}px`,
    borderRadius: "50%",
    background: tokens.color.primary,
    boxSizing: "border-box",
    display: "none",
  });

  pointer.append(arrow, dot);
  root.appendChild(pointer);
  shadowBody().appendChild(root);
  return { root, pointer, arrow, dot };
}

function placePointer(cue: CueNodes, point: CuePoint, durationMs: number) {
  const from = lastPoint;
  cue.pointer.style.transform = translate(point);
  if (durationMs > 0 && typeof cue.pointer.animate === "function") {
    // The inline transform is the final position; the animation only plays the way there (or a fade-in)
    const keyframes: Keyframe[] = from
      ? [{ transform: translate(from) }, { transform: translate(point) }]
      : [{ transform: translate(point), opacity: 0 }, { transform: translate(point), opacity: 1 }];
    cue.pointer.animate(keyframes, { duration: durationMs, easing: "ease-in-out" });
  }
}

function clearLinger() {
  if (lingerTimer !== undefined) clearTimeout(lingerTimer);
  lingerTimer = undefined;
}

/** Removes every cue node and timer, e.g. when the run stops */
export function dismissReplayCue() {
  clearLinger();
  if (labelTimer !== undefined) clearTimeout(labelTimer);
  labelTimer = undefined;
  nodes?.root.remove();
  nodes = null;
  lastPoint = null;
}

/**
 * Shows the pointer at the element and returns how long the step must wait for it to arrive.
 * Never throws: a cue that fails must not fail the replayed step.
 */
export function moveReplayCue(element: Element): { point: CuePoint | null; waitMs: number } {
  try {
    clearLinger();
    const reduced = prefersReducedMotion();
    const rect: CueRect = element.getBoundingClientRect();
    const point = getCuePoint(rect, { width: window.innerWidth, height: window.innerHeight });
    if (!nodes || !nodes.root.isConnected) nodes = createNodes();
    const waitMs = getTravelDuration(lastPoint, point, reduced);
    nodes.arrow.style.display = reduced ? "none" : "";
    nodes.dot.style.display = reduced ? "" : "none";
    placePointer(nodes, point, waitMs);
    lastPoint = point;
    return { point, waitMs };
  } catch (error) {
    console.warn("Replay cue could not be shown", error);
    return { point: null, waitMs: 0 };
  }
}

/** The expanding ring that marks a click at the point; reduced motion shows only the dot of the pointer */
export function pulseReplayCue(point: CuePoint) {
  if (!nodes) return;
  try {
    showClickLabel(point);
    if (prefersReducedMotion()) return;
    const ring = document.createElement("div");
    Object.assign(ring.style, {
      position: "absolute",
      left: `${-PULSE_SIZE / 2}px`,
      top: `${-PULSE_SIZE / 2}px`,
      width: `${PULSE_SIZE}px`,
      height: `${PULSE_SIZE}px`,
      borderRadius: "50%",
      boxSizing: "border-box",
      border: `${CLICK_RING_BORDER}px solid ${tokens.color.primary}`,
      background: tokens.color.primaryBg,
      opacity: "0",
    });
    // Under the arrow: its light fill must never hide the pointer tip (the pill is added after, on top)
    nodes.pointer.insertBefore(ring, nodes.arrow);
    if (typeof ring.animate === "function") {
      const animation = ring.animate(
        [
          { transform: "scale(0.3)", opacity: 0.9 },
          { transform: "scale(1.5)", opacity: 0 },
        ],
        { duration: PULSE_MS, easing: "ease-out" },
      );
      animation.onfinish = () => ring.remove();
    }
    // Also the fallback where animations are unavailable: the ring never outlives its time
    setTimeout(() => ring.remove(), PULSE_MS + FADE_MS);
  } catch (error) {
    console.warn("Replay cue pulse failed", error, point);
  }
}

/**
 * The small "Clicked" pill next to the pointer, right and below its tip like a tooltip. It is plain text shown
 * for CLICK_LABEL_MS; reduced motion changes nothing because it does not animate.
 */
function showClickLabel(point: CuePoint) {
  if (!nodes) return;
  if (labelTimer !== undefined) clearTimeout(labelTimer);
  nodes.pointer.querySelector("[data-hi-replay-label]")?.remove();
  const label = document.createElement("div");
  label.setAttribute("data-hi-replay-label", "");
  label.textContent = CLICK_LABEL_TEXT;
  Object.assign(label.style, {
    position: "absolute",
    whiteSpace: "nowrap",
    padding: `${CLICK_LABEL_PADDING.y}px ${CLICK_LABEL_PADDING.x}px`,
    // Fully rounded, like a name tag
    borderRadius: "999px",
    background: CLICK_LABEL_BACKGROUND,
    color: CLICK_LABEL_COLOR,
    font: `${CLICK_LABEL_FONT_WEIGHT} ${CLICK_LABEL_FONT_SIZE}px/1.2 ${tokens.font.family}`,
    boxShadow: `0 1px 3px ${CURSOR_SHADOW}`,
    visibility: "hidden",
  });
  nodes.pointer.appendChild(label);
  // Measured once it is in the DOM, so the label can flip when it would leave the viewport
  const size = label.getBoundingClientRect();
  const position = getLabelPosition(point, size, { width: window.innerWidth, height: window.innerHeight });
  label.style.left = `${position.x - point.x}px`;
  label.style.top = `${position.y - point.y}px`;
  label.style.visibility = "visible";
  labelTimer = setTimeout(() => {
    label.remove();
    labelTimer = undefined;
  }, CLICK_LABEL_MS);
}

/** Lets the pointer fade away after the last step; a following step cancels this and travels on */
export function scheduleReplayCueDismiss() {
  clearLinger();
  lingerTimer = setTimeout(() => {
    const cue = nodes;
    if (!cue) return;
    const finish = () => dismissReplayCue();
    if (prefersReducedMotion() || typeof cue.root.animate !== "function") {
      finish();
      return;
    }
    const fade = cue.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS });
    fade.onfinish = finish;
    lingerTimer = setTimeout(finish, FADE_MS + 100);
  }, prefersReducedMotion() ? LINGER_REDUCED_MS : LINGER_MS);
}
