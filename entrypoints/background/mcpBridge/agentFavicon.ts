/**
 * The favicon a tab shows while an AI agent works in it: a violet rounded square with "AI". An SVG data URL,
 * so nothing has to be web accessible and no page's CSP can block a file of the extension.
 */
const AGENT_FAVICON_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='#7c3aed'/>" +
  "<text x='16' y='22' font-size='16' font-weight='700' font-family='Arial,sans-serif' text-anchor='middle' fill='#fff'>AI</text></svg>";

export const AGENT_FAVICON_URL = `data:image/svg+xml,${encodeURIComponent(AGENT_FAVICON_SVG)}`;

/**
 * Swaps the favicon of the page it runs in for `url`, or puts the page's own back when `url` is null.
 * Runs in the page (chrome.scripting.executeScript), so it must stand alone: no imports, no outer variables.
 * Safe to run twice in a row. It leaves the page as it was: the original href and type of every icon link
 * are kept in an attribute and restored, and a link it had to add is removed.
 */
export function setPageFavicon(url: string | null): void {
  const SAVED = "data-hover-inspector-favicon";
  const OWN_ID = "hover-inspector-agent-favicon";
  const own = document.getElementById(OWN_ID);
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon" i]')).filter((link) => link !== own);

  if (url === null) {
    for (const link of links) {
      const saved = link.getAttribute(SAVED);
      if (saved === null) continue;
      const original = JSON.parse(saved) as { href: string | null; type: string | null };
      for (const [name, value] of [["href", original.href], ["type", original.type]] as const) {
        if (value === null) link.removeAttribute(name);
        else link.setAttribute(name, value);
      }
      link.removeAttribute(SAVED);
    }
    own?.remove();
    return;
  }

  for (const link of links) {
    if (!link.hasAttribute(SAVED)) {
      link.setAttribute(SAVED, JSON.stringify({ href: link.getAttribute("href"), type: link.getAttribute("type") }));
    }
    link.setAttribute("href", url);
    // A page that declares image/png would make the browser refuse the SVG
    link.setAttribute("type", "image/svg+xml");
  }

  if (links.length > 0) {
    own?.remove();
    return;
  }
  const added = (own as HTMLLinkElement | null) ?? document.createElement("link");
  added.id = OWN_ID;
  added.rel = "icon";
  added.type = "image/svg+xml";
  added.href = url;
  if (!added.isConnected) (document.head ?? document.documentElement).append(added);
}
