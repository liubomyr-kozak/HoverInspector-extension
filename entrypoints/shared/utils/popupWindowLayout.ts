import type { PopupRect, PopupRects } from "@entrypoints/shared/types/popupWindow";

/** Offset between windows that have no saved place yet, so the headers of a stack stay reachable. */
export const POPUP_STAGGER = { x: 32, y: 64 } as const;

export const isPopupRect = (value: unknown): value is PopupRect => {
  if (!value || typeof value !== "object") return false;
  const rect = value as Record<string, unknown>;
  return ["x", "y", "width", "height"].every((key) => typeof rect[key] === "number" && Number.isFinite(rect[key]));
};

/** Drops anything that is not a complete rectangle: saved data may come from an older version or be damaged. */
export const sanitizePopupRects = (value: unknown): PopupRects => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, rect]) => isPopupRect(rect)));
};

/**
 * Where a tool window opens: its own saved rectangle, otherwise the last one the user moved (the older,
 * single shared position) shifted by `stackIndex` steps so windows opened together do not cover each other.
 */
export const resolvePopupRect = (
  saved: PopupRects | undefined,
  fallback: PopupRect,
  id: string,
  stackIndex = 0,
): PopupRect => {
  const own = saved?.[id];
  if (own) return own;
  if (stackIndex <= 0) return fallback;
  return {
    ...fallback,
    x: fallback.x + POPUP_STAGGER.x * stackIndex,
    y: fallback.y + POPUP_STAGGER.y * stackIndex,
  };
};

/** The rectangle moved back inside the window, or `null` when it already fits. */
export const fitPopupRectIntoWindow = (
  rect: PopupRect,
  windowSize: { width: number; height: number },
): PopupRect | null => {
  const x = Math.max(0, Math.min(rect.x, windowSize.width - rect.width));
  const y = Math.max(0, Math.min(rect.y, windowSize.height - rect.height));
  return x === rect.x && y === rect.y ? null : { ...rect, x, y };
};
