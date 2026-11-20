import { errorMessage } from "@entrypoints/core/mcp/protocol";
import { AnnotationMode, AnnotationTone, type BridgeParams } from "@entrypoints/core/mcp/types";
import { ZINDEX_AGENT_ANNOTATIONS } from "@entrypoints/shared/constant/zIndex";
import { AGENT_ANNOTATIONS_ATTRIBUTE, HOVER_INSPECTOR_HOST_TAG } from "@entrypoints/shared/gifRecording/hiddenUi";
import { CURSOR_SHADOW } from "@entrypoints/shared/gifRecording/visual";
import { tokens } from "@entrypoints/shared/styles/tokens";
import { shadowBody } from "@entrypoints/shared/utils/shadowBody";

import {
  arrowTail,
  boxAround,
  closestPointOn,
  formatSize,
  isInViewport,
  placeBoxLabel,
  placePointLabel,
  placeTailLabel,
} from "./annotationGeometry";
import { parseAnnotationItems } from "./annotationInput";
import { describeElement } from "./describeElement";
import type {
  AnnotationPoint,
  AnnotationProblem,
  AnnotationRect,
  AnnotationRequest,
  ElementAnnotationRequest,
} from "./types";

/**
 * Boxes, arrows, sizes and labels an AI agent draws on the page through the annotate MCP tool, so a screenshot or GIF shows
 * what it is talking about. Plain DOM in one fixed layer of the extension's shadow root: nothing is added to the
 * page, and the layer stays on screen while screenshots and GIF frames hide the rest of the UI (hiddenUi.ts).
 * The boxes follow their elements on scroll and resize; they are removed by clear_annotations or when the
 * extension is switched off in the tab.
 */

/** All annotations on the page; `all: true` is cut at this many matches as well */
const MAX_ANNOTATIONS = 100;
const BOX_BORDER = 2;
const ARROW_WIDTH = 2.5;
/** Length and width of the arrowhead */
const ARROW_HEAD = { length: 12, width: 10 } as const;
const SVG_NS = "http://www.w3.org/2000/svg";

/** Each tone's colour carries white label text at 4.5:1 or more */
const TONE_COLOR: Record<AnnotationTone, string> = {
  [AnnotationTone.HIGHLIGHT]: tokens.color.primary,
  [AnnotationTone.ERROR]: tokens.color.danger,
  [AnnotationTone.WARNING]: tokens.color.warning,
  [AnnotationTone.SUCCESS]: tokens.color.success,
};

interface Annotation {
  id: string;
  request: AnnotationRequest;
  /** null for a label at a point */
  element: Element | null;
  box: HTMLElement | null;
  label: HTMLElement | null;
  arrow: SVGSVGElement | null;
}

let layer: HTMLElement | null = null;
let annotations: Annotation[] = [];
let nextId = 1;
let frame: number | null = null;

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

const toRect = (rect: DOMRect): AnnotationRect => ({
  x: Math.round(rect.x),
  y: Math.round(rect.y),
  width: Math.round(rect.width),
  height: Math.round(rect.height),
});

function getLayer(): HTMLElement {
  if (layer?.isConnected) return layer;
  layer = document.createElement("div");
  layer.setAttribute(AGENT_ANNOTATIONS_ATTRIBUTE, "");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    position: "fixed",
    inset: "0",
    pointerEvents: "none",
    overflow: "hidden",
    zIndex: String(ZINDEX_AGENT_ANNOTATIONS),
  });
  // A direct child of the shadow <body>: hiddenUi.ts keeps exactly that layer on screen
  shadowBody().appendChild(layer);
  return layer;
}

function createBox(tone: AnnotationTone): HTMLElement {
  const box = document.createElement("div");
  Object.assign(box.style, {
    position: "absolute",
    boxSizing: "border-box",
    border: `${BOX_BORDER}px solid ${TONE_COLOR[tone]}`,
    borderRadius: `${tokens.radius.sm}px`,
  });
  return box;
}

function createLabel(text: string, tone: AnnotationTone): HTMLElement {
  const label = document.createElement("div");
  label.textContent = text;
  Object.assign(label.style, {
    position: "absolute",
    left: "0",
    top: "0",
    maxWidth: "280px",
    padding: "2px 6px",
    borderRadius: `${tokens.radius.sm}px`,
    background: TONE_COLOR[tone],
    color: tokens.color.surface,
    font: `600 ${tokens.font.size.xs}px/16px ${tokens.font.family}`,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    boxShadow: `0 1px 3px ${CURSOR_SHADOW}`,
  });
  return label;
}

function createArrow(tone: AnnotationTone): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  Object.assign(svg.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", overflow: "visible" });
  const line = document.createElementNS(SVG_NS, "line");
  line.setAttribute("stroke", TONE_COLOR[tone]);
  line.setAttribute("stroke-width", String(ARROW_WIDTH));
  line.setAttribute("stroke-linecap", "round");
  const head = document.createElementNS(SVG_NS, "polygon");
  head.setAttribute("fill", TONE_COLOR[tone]);
  svg.append(line, head);
  return svg;
}

/** Points the arrow from `from` to `to`; the line stops inside the head, so the tip stays sharp */
function placeArrow(svg: SVGSVGElement, from: AnnotationPoint, to: AnnotationPoint) {
  const [line, head] = [svg.querySelector("line"), svg.querySelector("polygon")];
  if (!line || !head) return;
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const base = { x: to.x - ux * ARROW_HEAD.length, y: to.y - uy * ARROW_HEAD.length };
  const half = ARROW_HEAD.width / 2;
  line.setAttribute("x1", String(from.x));
  line.setAttribute("y1", String(from.y));
  line.setAttribute("x2", String(base.x + ux * 2));
  line.setAttribute("y2", String(base.y + uy * 2));
  head.setAttribute(
    "points",
    `${to.x},${to.y} ${base.x - uy * half},${base.y + ux * half} ${base.x + uy * half},${base.y - ux * half}`,
  );
}

const show = (node: HTMLElement | SVGSVGElement | null, visible: boolean) => {
  if (node) node.style.display = visible ? "" : "none";
};

/** A label's text: the agent's words, then the element's size when asked for */
function setLabelText(label: HTMLElement, request: ElementAnnotationRequest, rect: DOMRect) {
  const text = [request.label, request.showSize ? formatSize(rect) : null].filter(Boolean).join(" · ");
  if (label.textContent !== text) label.textContent = text;
}

/**
 * What an arrow without a box points at: the element's content (a heading's text, not its full-width block),
 * or the element itself when it has no measurable content
 */
function contentRect(element: Element, fallback: DOMRect): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(element);
  const content = typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null;
  return content && content.width > 0 && content.height > 0 ? content : fallback;
}

const moveLabel = (label: HTMLElement, position: AnnotationPoint) => {
  label.style.transform = `translate(${position.x}px, ${position.y}px)`;
};

function layoutOne(annotation: Annotation) {
  const size = viewport();
  const { box, label, arrow, element, request } = annotation;
  if (request.kind === "point") {
    if (label) moveLabel(label, placePointLabel(request, label.getBoundingClientRect(), size));
    return;
  }
  if (request.kind === "arrow") {
    if (arrow) placeArrow(arrow, request.from, request.to);
    if (label) moveLabel(label, placeTailLabel(request.from, request.to, label.getBoundingClientRect(), size));
    return;
  }
  // An element that left the page or is not rendered has nothing to point at
  const rect = element?.isConnected ? element.getBoundingClientRect() : null;
  const visible = rect !== null && (rect.width > 0 || rect.height > 0);
  [box, label, arrow].forEach((node) => show(node, visible));
  if (!visible) return;
  const area = boxAround(rect);
  if (box) {
    Object.assign(box.style, {
      left: `${area.x}px`,
      top: `${area.y}px`,
      width: `${area.width}px`,
      height: `${area.height}px`,
    });
  }
  if (label) setLabelText(label, request, rect);
  if (arrow && element) {
    // With a box the arrow points at the box; alone it points at what the element shows
    const target = box ? area : boxAround(contentRect(element, rect));
    const tail = request.arrowFrom ?? arrowTail(target, size);
    const tip = closestPointOn(target, tail);
    placeArrow(arrow, tail, tip);
    if (label) moveLabel(label, placeTailLabel(tail, tip, label.getBoundingClientRect(), size));
  } else if (label) {
    moveLabel(label, placeBoxLabel(area, label.getBoundingClientRect(), size));
  }
}

/** Puts every box on its element now; also called right before a screenshot */
export function layoutAnnotations() {
  if (annotations.length === 0) return;
  // The UI was mounted again (the extension restarted in the tab): the old layer and its boxes are gone
  if (!layer?.isConnected) {
    disposeAnnotations();
    return;
  }
  annotations.forEach(layoutOne);
}

const scheduleLayout = () => {
  if (frame !== null) return;
  frame = requestAnimationFrame(() => {
    frame = null;
    layoutAnnotations();
  });
};

// Capture: scrolling any scroll container of the page moves the boxed elements too
const listen = () => {
  window.addEventListener("scroll", scheduleLayout, { capture: true, passive: true });
  window.addEventListener("resize", scheduleLayout);
};

const unlisten = () => {
  window.removeEventListener("scroll", scheduleLayout, { capture: true });
  window.removeEventListener("resize", scheduleLayout);
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
};

function remove(annotation: Annotation) {
  annotation.box?.remove();
  annotation.label?.remove();
  annotation.arrow?.remove();
}

/** Removes every annotation, the layer and its listeners: the extension is switched off in the tab */
export function disposeAnnotations() {
  annotations.forEach(remove);
  annotations = [];
  unlisten();
  layer?.remove();
  layer = null;
}

/** The matches of a selector or XPath, never the extension's own host */
function findElements(request: ElementAnnotationRequest, limit: number): Element[] {
  const found: Element[] = [];
  const take = (element: Element) => {
    if (element.localName !== HOVER_INSPECTOR_HOST_TAG && found.length < limit) found.push(element);
  };
  if (request.selector) {
    const elements = document.querySelectorAll(request.selector);
    for (const element of Array.from(elements)) {
      take(element);
      if (!request.all && found.length > 0) break;
    }
  } else if (request.xpath) {
    const matches = document.evaluate(request.xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < matches.snapshotLength; i++) {
      const node = matches.snapshotItem(i);
      if (node instanceof Element) take(node);
      if (!request.all && found.length > 0) break;
    }
  }
  return found;
}

function add(request: AnnotationRequest, element: Element | null): Annotation {
  const root = getLayer();
  const onElement = request.kind === "element" ? request : null;
  const box = element && onElement?.box ? createBox(request.tone) : null;
  const arrow = request.kind === "arrow" || (element && onElement?.arrow) ? createArrow(request.tone) : null;
  // The text of a size label is set when the element is measured
  const label = request.label || onElement?.showSize ? createLabel(request.label ?? "", request.tone) : null;
  // Arrows under the boxes and labels, so a line never crosses a label's text
  if (arrow) root.appendChild(arrow);
  if (box) root.appendChild(box);
  if (label) root.appendChild(label);
  const annotation: Annotation = { id: `a${nextId++}`, request, element, box, label, arrow };
  annotations.push(annotation);
  return annotation;
}

function targetOf(request: AnnotationRequest): string {
  if (request.kind === "point") return `x ${request.x}, y ${request.y}`;
  if (request.kind === "arrow") return `arrow from x ${request.from.x}, y ${request.from.y} to x ${request.to.x}, y ${request.to.y}`;
  return request.selector ?? request.xpath ?? "";
}

function report(annotation: Annotation) {
  const { id, request, element } = annotation;
  const rect = element ? toRect(element.getBoundingClientRect()) : null;
  return {
    id,
    target: targetOf(request),
    ...(element ? { element: describeElement(element) } : {}),
    label: annotation.label?.textContent || null,
    tone: request.tone,
    ...(rect ? { rect, inViewport: isInViewport(rect, viewport()) } : {}),
  };
}

/** The annotate MCP tool */
export function annotate(params: BridgeParams) {
  const { requests, invalid } = parseAnnotationItems(params.items);
  if (params.mode !== AnnotationMode.APPEND) disposeAnnotations();
  const problems: AnnotationProblem[] = [...invalid];
  const created: Annotation[] = [];

  for (const { index, request } of requests) {
    const room = MAX_ANNOTATIONS - annotations.length;
    if (room <= 0) {
      problems.push({ index, reason: `The page already has ${MAX_ANNOTATIONS} annotations (clear_annotations removes them)` });
      continue;
    }
    if (request.kind !== "element") {
      created.push(add(request, null));
      continue;
    }
    let elements: Element[];
    try {
      elements = findElements(request, room);
    } catch (error) {
      problems.push({ index, reason: `Invalid ${request.selector ? "selector" : "XPath"}: ${errorMessage(error)}` });
      continue;
    }
    if (elements.length === 0) {
      problems.push({ index, reason: `No element matches "${targetOf(request)}"` });
      continue;
    }
    // One label is enough for all matches of an item: repeating it on every box would cover the page
    elements.forEach((element, i) => created.push(add(i === 0 ? request : { ...request, label: undefined }, element)));
  }

  if (created.length === 0) {
    throw new Error(`Nothing was annotated. ${problems.map(({ index, reason }) => `items[${index}]: ${reason}`).join("; ")}`);
  }
  if (params.scrollIntoView === true) {
    created.find((annotation) => annotation.element)?.element?.scrollIntoView({ block: "center", inline: "nearest" });
  }
  listen();
  layoutAnnotations();

  // Reported after the layout: a size label has its text by then
  return {
    annotations: created.map(report),
    problems,
    total: annotations.length,
    viewport: viewport(),
    devicePixelRatio: window.devicePixelRatio || 1,
    note:
      "rect and x/y are viewport CSS pixels; a screenshot is devicePixelRatio times larger. The annotations stay " +
      "until clear_annotations and appear in take_screenshot images and recorded GIFs.",
  };
}

/** The clear_annotations MCP tool: the given ids, or all */
export function clearAnnotations(params: BridgeParams) {
  const ids = Array.isArray(params.ids) ? params.ids.filter((id): id is string => typeof id === "string") : null;
  if (!ids) {
    const removed = annotations.length;
    disposeAnnotations();
    return { removed, remaining: 0 };
  }
  const wanted = new Set(ids);
  const gone = annotations.filter((annotation) => wanted.has(annotation.id));
  gone.forEach(remove);
  annotations = annotations.filter((annotation) => !wanted.has(annotation.id));
  if (annotations.length === 0) disposeAnnotations();
  const missing = ids.filter((id) => !gone.some((annotation) => annotation.id === id));
  return { removed: gone.length, remaining: annotations.length, ...(missing.length ? { unknownIds: missing } : {}) };
}
