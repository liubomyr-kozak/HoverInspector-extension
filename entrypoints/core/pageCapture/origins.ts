/**
 * The page-capture script is registered per origin, so every tab of that origin may hold a recorder, not only
 * the tabs an agent works in. When an origin is no longer held by any of those tabs, all its tabs are stopped.
 */

/** Origins held before and not after: their registration is gone, and their tabs must be put back */
export function releasedOrigins(before: Iterable<string>, after: Iterable<string>): string[] {
  const still = new Set(after);
  return [...new Set(before)].filter((origin) => !still.has(origin));
}

/** Tab URL patterns of these origins, for chrome.tabs.query */
export const originPatterns = (origins: string[]): string[] => origins.map((origin) => `${origin}/*`);
