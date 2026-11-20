/** Position and size of one floating tool window, in CSS pixels. */
export interface PopupRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Saved windows by tool id (`LauncherIcons.ts`). */
export type PopupRects = Record<string, PopupRect>;

/** Where one tool window was saved: its own entry, or the shared fallback when `id` is omitted. */
export interface PopupRectChange {
  id?: string;
  position: PopupRect;
}
