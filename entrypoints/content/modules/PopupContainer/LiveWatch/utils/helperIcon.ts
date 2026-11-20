import { getFrameClipRect, getRectInTopViewport, intersectRects, PlainRect } from "@entrypoints/shared/utils/frames";
import { HelperField } from "./fieldHelper";
import { isInputElement, isTextAreaElement } from "./dom";

/** The icon's size in a field of normal height; smaller fields get a smaller icon */
export const HELPER_ICON_SIZE = 20;
/** Below this the icon is not drawn: the field is a custom control or too small to hold it */
export const HELPER_ICON_MIN_SIZE = 14;
/** Space between the icon and the field's border */
const INSET = 4;
/** Chrome draws the number spinner at the right end of a number input */
const NUMBER_SPINNER_WIDTH = 16;
/** And the clear button of a search input that holds text */
const SEARCH_CANCEL_WIDTH = 16;

export interface HelperIconShape {
  /** The field's box in the top window's viewport */
  rect: PlainRect;
  /** The part of the top viewport where the field can be seen (scroll containers, frames, the viewport) */
  clip: PlainRect;
  /** A textarea or editor: the icon goes to the top right corner, not the middle of the right end */
  multiline: boolean;
  /** Room the browser's own controls or a scrollbar take at the right end */
  endInset: number;
}

export interface HelperIconPlacement {
  left: number;
  top: number;
  size: number;
}

/** Where the icon sits inside the field's right end, or null when it would not fit or not be seen in full */
export function helperIconPlacement({ rect, clip, multiline, endInset }: HelperIconShape): HelperIconPlacement | null {
  const size = Math.min(HELPER_ICON_SIZE, Math.floor(rect.height - INSET));
  if (size < HELPER_ICON_MIN_SIZE || rect.width < size * 3 + endInset) return null;
  const left = rect.left + rect.width - endInset - INSET - size;
  const top = multiline ? rect.top + INSET : rect.top + (rect.height - size) / 2;
  const inside =
    left >= clip.left &&
    top >= clip.top &&
    left + size <= clip.left + clip.width &&
    top + size <= clip.top + clip.height;
  return inside ? { left, top, size } : null;
}

const CLIPPING_OVERFLOW = /auto|scroll|hidden|clip/;

/** The parent element, stepping out of a page's own shadow root to its host */
const parentOf = (element: Element): Element | null =>
  element.parentElement ?? (element.getRootNode() as Partial<ShadowRoot>).host ?? null;

/**
 * The part of the top viewport where the field can be seen: the viewport, cut down by the frames it is
 * in and by every ancestor that scrolls or hides its overflow.
 */
export function visibleAreaOf(field: HelperField): PlainRect {
  let clip: PlainRect = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  const frameClip = getFrameClipRect(field);
  if (frameClip) clip = intersectRects(clip, frameClip);
  const { defaultView: view, body, documentElement } = field.ownerDocument;
  // The overflow of <body> and <html> belongs to the viewport, which is already the starting clip
  for (let node = parentOf(field); node && node !== body && node !== documentElement; node = parentOf(node)) {
    const style = view?.getComputedStyle(node);
    if (style && (CLIPPING_OVERFLOW.test(style.overflowX) || CLIPPING_OVERFLOW.test(style.overflowY))) {
      clip = intersectRects(clip, getRectInTopViewport(node));
    }
  }
  return clip;
}

/** Room at the right end taken by the browser's own controls and the scrollbar of a textarea */
export function endInsetOf(field: HelperField): number {
  if (isInputElement(field)) {
    const type = (field.getAttribute("type") || "text").toLowerCase();
    if (type === "number") return NUMBER_SPINNER_WIDTH;
    if (type === "search" && field.value) return SEARCH_CANCEL_WIDTH;
    return 0;
  }
  if (!isTextAreaElement(field)) return 0;
  const style = field.ownerDocument.defaultView?.getComputedStyle(field);
  const borders = (parseFloat(style?.borderLeftWidth ?? "") || 0) + (parseFloat(style?.borderRightWidth ?? "") || 0);
  return Math.max(0, field.offsetWidth - field.clientWidth - borders);
}

/**
 * Whether the page shows the field, not a dialog, a sticky header or a loading veil over it. Two points are
 * tried, the middle and near the right end: a floating label may cover one, the field's own suffix the other.
 * The extension's own host is skipped: the icon itself sits over the field.
 */
export function isFieldOnTop(field: HelperField): boolean {
  const root = field.getRootNode() as Partial<DocumentOrShadowRoot>;
  if (typeof root.elementsFromPoint !== "function") return true;
  const rect = field.getBoundingClientRect();
  const middle = rect.top + Math.min(rect.height / 2, HELPER_ICON_SIZE / 2 + INSET);
  return [rect.left + rect.width / 2, rect.left + rect.width * 0.85].some((x) => {
    const hit = root.elementsFromPoint!(x, middle).find((element) => element.localName !== "hover-inspector");
    // Nothing at the point: it is outside the viewport, which visibleAreaOf already decides
    return !hit || hit === field || field.contains(hit);
  });
}
