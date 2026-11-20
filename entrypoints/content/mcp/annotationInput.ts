import { AnnotationTone } from "@entrypoints/core/mcp/types";

import type { AnnotationPoint, AnnotationRequest, ParsedAnnotationItems } from "./types";

/** Items per annotate call */
export const MAX_ANNOTATION_ITEMS = 50;
/** Longer labels are cut: a label names a finding, it is not a report */
export const MAX_LABEL_LENGTH = 200;

const TONES = new Set<string>(Object.values(AnnotationTone));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const point = (value: unknown): AnnotationPoint | null =>
  isRecord(value) && finite(value.x) && finite(value.y) ? { x: value.x, y: value.y } : null;

/** One item, or the reason it cannot be drawn */
function parseItem(item: unknown): AnnotationRequest | string {
  if (!isRecord(item)) return "An item must be an object";
  if (item.label !== undefined && typeof item.label !== "string") return "label must be text";
  if (item.tone !== undefined && !(typeof item.tone === "string" && TONES.has(item.tone))) {
    return `tone must be one of: ${[...TONES].join(", ")}`;
  }
  const label = text(item.label)?.slice(0, MAX_LABEL_LENGTH);
  const tone = (item.tone as AnnotationTone | undefined) ?? AnnotationTone.HIGHLIGHT;
  const selector = text(item.selector);
  const xpath = text(item.xpath);

  if (selector && xpath) return "Pass selector or xpath, not both";
  if (selector || xpath) {
    const arrowFrom = item.arrowFrom === undefined ? undefined : point(item.arrowFrom);
    if (arrowFrom === null) return "arrowFrom must be { x, y } in viewport pixels";
    const arrow = item.arrow === true || arrowFrom !== undefined;
    const box = item.box !== false;
    if (!box && !arrow) return "box: false needs arrow: true, or nothing points at the element";
    return {
      kind: "element",
      selector,
      xpath,
      all: item.all === true,
      label,
      tone,
      box,
      showSize: item.showSize === true,
      arrow,
      ...(arrowFrom ? { arrowFrom } : {}),
    };
  }
  if (item.from !== undefined || item.to !== undefined) {
    const from = point(item.from);
    const to = point(item.to);
    if (!from || !to) return "An arrow needs from and to as { x, y } in viewport pixels";
    return { kind: "arrow", from, to, label, tone };
  }
  if (finite(item.x) && finite(item.y)) {
    if (!label) return "A label at x and y needs its text in label";
    return { kind: "point", x: item.x, y: item.y, label, tone };
  }
  return "Pass selector, xpath, from and to (an arrow), or x and y (a label)";
}

/**
 * Checks the `items` of an annotate call. A bad item is reported back instead of failing the others; a missing
 * or oversized list fails the call.
 */
export function parseAnnotationItems(value: unknown): ParsedAnnotationItems {
  if (!Array.isArray(value) || value.length === 0) throw new Error("items must be a non-empty list");
  if (value.length > MAX_ANNOTATION_ITEMS) throw new Error(`At most ${MAX_ANNOTATION_ITEMS} items per call`);
  const parsed: ParsedAnnotationItems = { requests: [], invalid: [] };
  value.forEach((item, index) => {
    const result = parseItem(item);
    if (typeof result === "string") parsed.invalid.push({ index, reason: result });
    else parsed.requests.push({ index, request: result });
  });
  return parsed;
}
