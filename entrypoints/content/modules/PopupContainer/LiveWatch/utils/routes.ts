/** A path segment that names one record rather than a page: a number, a GUID, a hex or mixed id */
const ID_SEGMENT = /^(?:\d+|[0-9a-f]{8}-[0-9a-f-]{4,}|(?=[0-9a-z_-]*\d)[0-9a-z_-]{12,})$/i;

/**
 * The page a URL shows, without what changes from round to round: the origin is dropped (repeats are
 * per site) and record ids in the path become ":id". `/org/01a0392f-…/venue/42` and `/org/7f3a…/venue/7`
 * are one page.
 */
export function routeOf(url: string | undefined): string {
  if (!url) return "/";
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url.split(/[?#]/)[0];
  }
  const segments = path
    .split("/")
    .filter(Boolean)
    .map((segment) => (ID_SEGMENT.test(decodeURIComponent(segment)) ? ":id" : segment));
  return `/${segments.join("/")}`;
}

/** What a page without a known title is called: the last path segment that names a page, not a record ("/a/:id/configurations" gives "configurations") */
export function routeLabel(route: string): string {
  const segment = route
    .split("/")
    .filter((part) => part && part !== ":id")
    .pop();
  if (!segment) return "Home";
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Whether `ancestor` is a page above `route` in the path ("/a/:id" is above "/a/:id/b/c") */
export function isAncestorRoute(ancestor: string, route: string): boolean {
  const base = ancestor === "/" ? "" : ancestor;
  return route !== ancestor && route.startsWith(`${base}/`);
}

/** Whether `ancestor` is the page right above `route`: one path segment less */
export function isParentRoute(ancestor: string, route: string): boolean {
  return isAncestorRoute(ancestor, route) && !route.slice(ancestor === "/" ? 1 : ancestor.length + 1).includes("/");
}
