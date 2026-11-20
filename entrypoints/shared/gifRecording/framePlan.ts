import { easeInOut, lerpPoint } from "./geometry";
import { GifCueKind, GifCueStyle, GifFrameKind, GifRecordingMode, type GifPoint } from "./types";

/** What the planner needs to know about a captured frame */
export interface PlanFrame {
  kind: GifFrameKind;
  cueKind: GifCueKind | null;
  point: GifPoint | null;
}

/** One pointer action: the cursor goes to `point` over `baseFrame` and acts there; `afterFrame` shows the result */
export interface PlanStep {
  point: GifPoint;
  cueKind: GifCueKind;
  baseFrame: number;
  afterFrame: number | null;
}

/** One GIF frame: a captured frame plus the synthetic overlay drawn on it (coordinates in viewport CSS pixels) */
export interface PlannedFrame {
  frame: number;
  delayMs: number;
  cursor: { point: GifPoint; alpha: number } | null;
  /** 0..1 growth of the click ring, null when there is none */
  ringProgress: number | null;
  label: boolean;
}

export const TRAVEL_FRAMES = 6;
export const TRAVEL_FRAME_MS = 50;
export const APPEAR_FRAMES = 3;
export const RING_FRAMES = 4;
export const RING_FRAME_MS = 60;
/** The "Clicked" label stays this long after the ring */
export const LABEL_HOLD_MS = 700;
export const POINT_HOLD_MS = 300;
export const AFTER_HOLD_MS = 600;
export const FINAL_HOLD_MS = 1000;
const SAME_POINT_PX = 2;

const distance = (a: GifPoint, b: GifPoint) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Turns the captured frames (in capture order) into pointer actions.
 * Scenario runs: a BEFORE frame opens an action, the AFTER frame with the same point and cue closes it; an AFTER
 * frame without its BEFORE (skipped capture) is both the base and the result of its action.
 * Manual recordings: the frame before each click is its base, the frame taken after the click is its result.
 */
export function buildPlanSteps(frames: PlanFrame[], mode: GifRecordingMode): PlanStep[] {
  const steps: PlanStep[] = [];
  if (mode === GifRecordingMode.MANUAL) {
    let previous: number | null = null;
    frames.forEach((frame, index) => {
      if (frame.kind === GifFrameKind.AFTER && frame.point) {
        steps.push({
          point: frame.point,
          cueKind: frame.cueKind ?? GifCueKind.CLICK,
          baseFrame: previous ?? index,
          afterFrame: previous === null ? null : index,
        });
      }
      previous = index;
    });
    return steps;
  }

  frames.forEach((frame, index) => {
    if (!frame.point) return;
    const cueKind = frame.cueKind ?? GifCueKind.POINT;
    if (frame.kind === GifFrameKind.BEFORE) {
      steps.push({ point: frame.point, cueKind, baseFrame: index, afterFrame: null });
    } else if (frame.kind === GifFrameKind.AFTER) {
      const last = steps[steps.length - 1];
      const closesLast =
        last && last.afterFrame === null && last.cueKind === cueKind && distance(last.point, frame.point) < SAME_POINT_PX;
      if (closesLast) last.afterFrame = index;
      else steps.push({ point: frame.point, cueKind, baseFrame: index, afterFrame: null });
    }
  });
  return steps;
}

/** A captured frame's time, for the real-time timeline; frames stored before it was recorded have none */
export interface TimedFrame {
  capturedAt?: number;
}

/** Shortest frame a GIF shows; also the time left over after an action's animation that is still worth a frame */
export const MIN_FRAME_MS = 20;
/** A longer gap between two captures (page loading, tab in the background) is shown for this long */
export const MAX_GAP_MS = 5000;
/** After an action the cursor rests where it acted this long, then goes away, like the live pointer */
export const CURSOR_LINGER_MS = 1200;

/** How long frame `index` stays on screen: the real time until the next capture */
function gapAfter(frames: TimedFrame[], index: number): number {
  const current = frames[index].capturedAt;
  const next = frames[index + 1]?.capturedAt;
  if (index === frames.length - 1) return FINAL_HOLD_MS;
  if (current === undefined || next === undefined) return AFTER_HOLD_MS;
  return Math.min(Math.max(next - current, MIN_FRAME_MS), MAX_GAP_MS);
}

/** VIDEO style: a click is only a ripple at its point, no cursor (alpha 0 carries the point) and no label */
function rippleFrames(step: PlanStep): PlannedFrame[] {
  if (step.cueKind !== GifCueKind.CLICK) return [];
  return Array.from({ length: RING_FRAMES }, (_unused, i) => ({
    frame: step.baseFrame,
    delayMs: RING_FRAME_MS,
    cursor: { point: step.point, alpha: 0 },
    ringProgress: (i + 1) / RING_FRAMES,
    label: false,
  }));
}

/** The cursor's way to one action over its base frame: appear or travel, then the click ring and label or a short hold */
function actionFrames(step: PlanStep, previousPoint: GifPoint | null): PlannedFrame[] {
  const { point, baseFrame: frame } = step;
  const planned: PlannedFrame[] = [];
  const at = (position: GifPoint, alpha = 1) => ({ point: position, alpha });

  if (!previousPoint) {
    for (let i = 1; i <= APPEAR_FRAMES; i++) {
      planned.push({ frame, delayMs: TRAVEL_FRAME_MS, cursor: at(point, i / APPEAR_FRAMES), ringProgress: null, label: false });
    }
  } else if (distance(previousPoint, point) < SAME_POINT_PX) {
    planned.push({ frame, delayMs: TRAVEL_FRAME_MS, cursor: at(point), ringProgress: null, label: false });
  } else {
    for (let i = 1; i <= TRAVEL_FRAMES; i++) {
      const position = lerpPoint(previousPoint, point, easeInOut(i / TRAVEL_FRAMES));
      planned.push({ frame, delayMs: TRAVEL_FRAME_MS, cursor: at(position), ringProgress: null, label: false });
    }
  }

  if (step.cueKind === GifCueKind.CLICK) {
    for (let i = 1; i <= RING_FRAMES; i++) {
      planned.push({ frame, delayMs: RING_FRAME_MS, cursor: at(point), ringProgress: i / RING_FRAMES, label: true });
    }
    planned.push({ frame, delayMs: LABEL_HOLD_MS, cursor: at(point), ringProgress: null, label: true });
  } else {
    planned.push({ frame, delayMs: POINT_HOLD_MS, cursor: at(point), ringProgress: null, label: false });
  }
  return planned;
}

/**
 * The GIF as a recording in real time: every captured frame stays on screen until the next capture (the timer
 * frames of a recording and the frames around each action alike). On the base frame of an action the cursor
 * travels to it and clicks; that animation takes its own time and replaces as much of the real time as it lasts.
 * After an action the cursor rests where it acted for CURSOR_LINGER_MS, then goes away (a later page load must not
 * show it hanging in the middle of another page); the next action then lets it appear again.
 * In VIDEO style there is no cursor at all: a click is a short ripple at its point, and that is all.
 */
export function planGifTimeline(frames: TimedFrame[], steps: PlanStep[], style: GifCueStyle = GifCueStyle.POINTER): PlannedFrame[] {
  const video = style === GifCueStyle.VIDEO;
  const stepAt = new Map(steps.map((step) => [step.baseFrame, step]));
  const planned: PlannedFrame[] = [];
  let cursor: GifPoint | null = null;
  /** Time shown since the last action ended */
  let sinceAction = 0;

  frames.forEach((_frame, index) => {
    const realMs = gapAfter(frames, index);
    const step = stepAt.get(index);
    let restMs = realMs;
    if (step) {
      const animation = video ? rippleFrames(step) : actionFrames(step, cursor);
      planned.push(...animation);
      // A video has no cursor to rest anywhere
      cursor = video ? null : step.point;
      sinceAction = 0;
      restMs = realMs - animation.reduce((sum, item) => sum + item.delayMs, 0);
      if (restMs < MIN_FRAME_MS) return;
    } else if (cursor && sinceAction >= CURSOR_LINGER_MS) {
      cursor = null;
    }
    planned.push({ frame: index, delayMs: restMs, cursor: cursor ? { point: cursor, alpha: 1 } : null, ringProgress: null, label: false });
    sinceAction += restMs;
  });

  const last = planned[planned.length - 1];
  if (last) last.delayMs = Math.max(last.delayMs, FINAL_HOLD_MS);
  return planned;
}
