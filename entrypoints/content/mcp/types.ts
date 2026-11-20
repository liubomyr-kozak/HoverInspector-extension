import type { AnnotationTone } from "@entrypoints/core/mcp/types";

/** A box (with an optional label) around the elements matched by a selector or an XPath */
export interface ElementAnnotationRequest {
  kind: "element";
  selector?: string;
  xpath?: string;
  /** Every match instead of the first one */
  all: boolean;
  label?: string;
  tone: AnnotationTone;
  /** Draw the box around the element (false: only the arrow points at it) */
  box: boolean;
  /** Add the element's size in CSS pixels to its label, e.g. "320 × 48" */
  showSize: boolean;
  /** An arrow points at the element; the label goes to its tail */
  arrow: boolean;
  /** Where the arrow starts (viewport CSS pixels); default: placed beside the element */
  arrowFrom?: AnnotationPoint;
}

/** An arrow between two viewport points, with an optional label at its tail */
export interface ArrowAnnotationRequest {
  kind: "arrow";
  from: AnnotationPoint;
  to: AnnotationPoint;
  label?: string;
  tone: AnnotationTone;
}

/** A label pinned to a point of the viewport, in CSS pixels */
export interface PointAnnotationRequest {
  kind: "point";
  x: number;
  y: number;
  label: string;
  tone: AnnotationTone;
}

export type AnnotationRequest = ElementAnnotationRequest | PointAnnotationRequest | ArrowAnnotationRequest;

/** An item of the annotate call that could not be drawn, by its position in `items` */
export interface AnnotationProblem {
  index: number;
  reason: string;
}

export interface ParsedAnnotationItems {
  requests: Array<{ index: number; request: AnnotationRequest }>;
  invalid: AnnotationProblem[];
}

/** Viewport rectangle in CSS pixels */
export interface AnnotationRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AnnotationSize {
  width: number;
  height: number;
}

export interface AnnotationPoint {
  x: number;
  y: number;
}
