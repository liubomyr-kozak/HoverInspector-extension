import { beforeEach, describe, expect, it } from "vitest";

import { AGENT_FAVICON_URL, setPageFavicon } from "../agentFavicon";

const links = () => Array.from(document.head.querySelectorAll("link"));

beforeEach(() => {
  document.head.innerHTML = "";
});

describe("setPageFavicon", () => {
  it("adds an icon link to a page without one, and removes it again", () => {
    setPageFavicon(AGENT_FAVICON_URL);
    expect(links()).toHaveLength(1);
    expect(links()[0].getAttribute("href")).toBe(AGENT_FAVICON_URL);
    setPageFavicon(null);
    expect(links()).toHaveLength(0);
  });

  it("swaps the page's own icon links and puts them back exactly", () => {
    document.head.innerHTML =
      '<link rel="icon" href="/a.png" type="image/png"><link rel="shortcut icon" href="/b.ico"><link rel="apple-touch-icon" href="/c.png">';
    setPageFavicon(AGENT_FAVICON_URL);
    const [first, second, apple] = links();
    expect(first.getAttribute("href")).toBe(AGENT_FAVICON_URL);
    expect(first.getAttribute("type")).toBe("image/svg+xml");
    expect(second.getAttribute("href")).toBe(AGENT_FAVICON_URL);
    expect(apple.getAttribute("href")).toBe("/c.png");
    setPageFavicon(null);
    expect(first.getAttribute("href")).toBe("/a.png");
    expect(first.getAttribute("type")).toBe("image/png");
    expect(second.getAttribute("href")).toBe("/b.ico");
    expect(second.hasAttribute("type")).toBe(false);
    expect(first.attributes).toHaveLength(3);
    expect(links()).toHaveLength(3);
  });

  it("keeps the first original when it runs twice in a row", () => {
    document.head.innerHTML = '<link rel="icon" href="/a.png">';
    setPageFavicon(AGENT_FAVICON_URL);
    setPageFavicon(AGENT_FAVICON_URL);
    setPageFavicon(null);
    expect(links()[0].getAttribute("href")).toBe("/a.png");
  });

  it("does nothing when restoring a page it never changed", () => {
    document.head.innerHTML = '<link rel="icon" href="/a.png">';
    setPageFavicon(null);
    expect(links()[0].getAttribute("href")).toBe("/a.png");
  });
});
