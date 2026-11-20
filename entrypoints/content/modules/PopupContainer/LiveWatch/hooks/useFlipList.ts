import { useCallback, useLayoutEffect, useRef } from "react";

/** How long a row takes to slide to its new place */
export const FLIP_MS = 200;

export const prefersReducedMotion = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Slides list rows to their new places when their order changes (FLIP: the row is first put back where it was, then
 * moves to where it is). `order` changes whenever the order does; rows are keyed by id through the returned
 * `register`. Positions are offsets inside the rows' container, so scrolling never counts as a move. Nothing moves
 * for users who prefer reduced motion.
 */
export function useFlipList(order: string): (id: string) => (element: HTMLElement | null) => void {
  const elements = useRef(new Map<string, HTMLElement>());
  const offsets = useRef(new Map<string, number>());
  const lastOrder = useRef(order);
  const timers = useRef(new Set<number>());

  useLayoutEffect(() => {
    const reorder = lastOrder.current !== order;
    lastOrder.current = order;
    const animate = reorder && !prefersReducedMotion();
    const next = new Map<string, number>();
    elements.current.forEach((element, id) => {
      const top = element.offsetTop;
      next.set(id, top);
      const before = offsets.current.get(id);
      if (!animate || before === undefined || before === top) return;
      element.style.transition = "none";
      element.style.transform = `translateY(${before - top}px)`;
      // Commits the starting position before the transition begins
      void element.offsetHeight;
      element.style.transition = `transform ${FLIP_MS}ms ease-out`;
      element.style.transform = "";
      const timer = window.setTimeout(() => {
        element.style.transition = "";
        timers.current.delete(timer);
      }, FLIP_MS);
      timers.current.add(timer);
    });
    offsets.current = next;
  });

  useLayoutEffect(() => {
    const pending = timers.current;
    const rows = elements.current;
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer));
      pending.clear();
      rows.forEach((element) => {
        element.style.transition = "";
        element.style.transform = "";
      });
    };
  }, []);

  return useCallback((id: string) => (element: HTMLElement | null) => {
    if (element) elements.current.set(id, element);
    else elements.current.delete(id);
  }, []);
}
