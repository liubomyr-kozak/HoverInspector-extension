import { prefersReducedMotion } from "../hooks/useFlipList";

/**
 * The scrollTop that shows a row inside its scroll container, with `block: "nearest"` semantics but the row's
 * header kept in view first. `topInset` is the part at the top of the view covered by sticky elements (the section
 * header): the row's top must sit below it. A row whose top is hidden moves its top to the inset edge; a row that
 * fits and hangs below the edge moves its bottom to the edge (its top stays visible); a row taller than the visible
 * part aligns its top, so the header wins over the end of the step list. Returns null when the row is already visible.
 */
export function revealScrollTop(rowTop: number, rowHeight: number, scrollTop: number, viewHeight: number, topInset = 0): number | null {
  const visibleTop = scrollTop + topInset;
  if (rowTop < visibleTop) return rowTop - topInset;
  const rowBottom = rowTop + rowHeight;
  if (rowBottom <= scrollTop + viewHeight) return null;
  if (rowHeight > viewHeight - topInset) return rowTop - topInset;
  return rowBottom - viewHeight;
}

/**
 * How far sticky elements pinned to the container's top cover its view: the lowest bottom edge among them, measured
 * from the container's top border. A sticky header at the top of the dock hides whatever scrolls under it.
 */
function stickyTopInset(container: HTMLElement): number {
  const containerTop = container.getBoundingClientRect().top;
  let inset = 0;
  container.querySelectorAll<HTMLElement>("*").forEach((element) => {
    const style = getComputedStyle(element);
    if (style.position !== "sticky") return;
    const rect = element.getBoundingClientRect();
    const stickyOffset = parseFloat(style.top) || 0;
    // Pinned: its top sits at the offset it sticks to (a sticky element still in flow lies further down)
    if (rect.top - containerTop > stickyOffset + 0.5) return;
    inset = Math.max(inset, rect.bottom - containerTop);
  });
  return inset;
}

/** The nearest ancestor that scrolls vertically; inside the shadow root the walk stops before the host page */
function verticalScrollParent(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}

/**
 * Brings a row's header into view by scrolling only its own scroll container (the groups dock), never the host page
 * or the panel around it. The first row goes back to the top of the dock. Otherwise smooth, unless the user prefers
 * reduced motion.
 */
export function revealRowInScrollParent(row: HTMLElement, isFirst: boolean): void {
  const container = verticalScrollParent(row);
  if (!container) return;
  if (isFirst) {
    container.scrollTop = 0;
    return;
  }
  const rowRect = row.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const rowTop = rowRect.top - containerRect.top + container.scrollTop;
  const next = revealScrollTop(rowTop, rowRect.height, container.scrollTop, container.clientHeight, stickyTopInset(container));
  if (next === null) return;
  if (!prefersReducedMotion() && typeof container.scrollTo === "function") container.scrollTo({ top: next, behavior: "smooth" });
  else container.scrollTop = next;
}
