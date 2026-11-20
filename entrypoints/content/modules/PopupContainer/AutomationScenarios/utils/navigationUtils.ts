/**
 * Whether going to `target` from `current` only changes the fragment (#...). The browser then stays on the same
 * document: no page load happens, so there is no `load` event to wait for. SPAs with hash routing work this way.
 */
export function isSameDocumentNavigation(target: string, current: string): boolean {
  try {
    const next = new URL(target, current);
    const now = new URL(current);
    return next.hash !== "" && next.href.split("#")[0] === now.href.split("#")[0];
  } catch {
    return false;
  }
}

/** How long a step waits for a navigation to a new document before it fails instead of hanging the run */
export const NAVIGATION_LOAD_TIMEOUT_MS = 30000;
/** Time a hash-routing SPA gets to react to a fragment change */
export const SAME_DOCUMENT_SETTLE_MS = 400;
