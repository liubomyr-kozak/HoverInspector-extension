import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnnotationMode } from "@entrypoints/core/mcp/types";

vi.mock("../describeElement", () => ({ describeElement: (element: Element) => element.localName }));

import { annotate, clearAnnotations, disposeAnnotations } from "../annotations";
import { hideUiForScreenshot, restoreUiAfterScreenshot } from "../screenshotUi";

const LAYER = "[data-hi-agent-annotations]";

function mountUi() {
  const host = document.createElement("hover-inspector");
  host.style.display = "block";
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  const html = document.createElement("html");
  const body = document.createElement("body");
  const panel = document.createElement("div");
  panel.id = "panel";
  body.appendChild(panel);
  html.appendChild(body);
  root.appendChild(html);
  document.body.insertAdjacentHTML("beforeend", '<button class="buy">Buy</button><button class="buy">Buy 2</button><p>Text</p>');
  return { host, root };
}

const layer = (root: ShadowRoot) => root.querySelector<HTMLElement>(LAYER);

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    callback(0);
    return 1;
  });
});

afterEach(() => {
  disposeAnnotations();
  restoreUiAfterScreenshot();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("annotate", () => {
  it("draws one layer in the shadow body with a box per match and one label per item", () => {
    const { root } = mountUi();
    const result = annotate({ items: [{ selector: ".buy", all: true, label: "Buy buttons" }, { x: 5, y: 5, label: "Note" }] });
    const drawn = layer(root);
    expect(drawn?.parentElement?.localName).toBe("body");
    expect(result.annotations.map((annotation) => annotation.id)).toHaveLength(3);
    expect(result.annotations.map((annotation) => annotation.label)).toEqual(["Buy buttons", null, "Note"]);
    expect(drawn?.textContent).toBe("Buy buttonsNote");
    expect(result.total).toBe(3);
  });

  it("draws arrows under the labels and shows sizes in the label", () => {
    const { root } = mountUi();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(40, 200, 120, 32));
    const result = annotate({
      items: [
        { selector: "p", showSize: true, arrow: true, label: "Too small" },
        { from: { x: 10, y: 10 }, to: { x: 60, y: 60 } },
      ],
    });
    const drawn = layer(root);
    expect(drawn?.querySelectorAll("svg")).toHaveLength(2);
    expect(drawn?.firstElementChild?.localName).toBe("svg");
    expect(result.annotations[0].label).toBe("Too small · 120 × 32");
    expect(drawn?.querySelector("svg polygon")?.getAttribute("points")).toBeTruthy();
  });

  it("reports items that match nothing and still draws the rest", () => {
    mountUi();
    const result = annotate({ items: [{ selector: ".missing" }, { selector: "p" }, { selector: "[[" }] });
    expect(result.annotations).toHaveLength(1);
    expect(result.problems.map(({ index }) => index)).toEqual([0, 2]);
    expect(result.problems[1].reason).toContain("Invalid selector");
  });

  it("fails when nothing could be drawn", () => {
    mountUi();
    expect(() => annotate({ items: [{ selector: ".missing" }] })).toThrow("Nothing was annotated");
  });

  it("replaces the annotations by default and appends on request", () => {
    mountUi();
    annotate({ items: [{ selector: "p" }] });
    expect(annotate({ items: [{ selector: ".buy" }] }).total).toBe(1);
    expect(annotate({ items: [{ selector: "p" }], mode: AnnotationMode.APPEND }).total).toBe(2);
  });

  it("clears the given ids, or all, and removes the layer and its listeners at the end", () => {
    const { root } = mountUi();
    const remove = vi.spyOn(window, "removeEventListener");
    const { annotations } = annotate({ items: [{ selector: "p" }, { selector: ".buy" }] });
    expect(clearAnnotations({ ids: [annotations[0].id, "nope"] })).toEqual({ removed: 1, remaining: 1, unknownIds: ["nope"] });
    expect(clearAnnotations({})).toEqual({ removed: 1, remaining: 0 });
    expect(layer(root)).toBeNull();
    expect(remove).toHaveBeenCalledWith("scroll", expect.any(Function), { capture: true });
  });
});

describe("hideUiForScreenshot", () => {
  it("hides the panel but keeps the annotations, and puts the panel back", async () => {
    const { host, root } = mountUi();
    annotate({ items: [{ selector: "p", label: "Here" }] });
    const answer = await hideUiForScreenshot();
    expect(answer.hidden).toBe(true);
    expect(host.style.display).toBe("block");
    const style = root.querySelector("style[data-hi-keep-style]");
    expect(style?.textContent).toContain("body > :not([data-hi-agent-annotations]),");
    expect(restoreUiAfterScreenshot()).toEqual({ restored: true });
    expect(root.querySelector("style[data-hi-keep-style]")).toBeNull();
    expect(layer(root)).not.toBeNull();
  });

  it("brings the UI back by itself when the restore never comes", async () => {
    const { root } = mountUi();
    vi.useFakeTimers();
    await hideUiForScreenshot();
    expect(root.querySelector("style[data-hi-keep-style]")).not.toBeNull();
    vi.advanceTimersByTime(5000);
    expect(root.querySelector("style[data-hi-keep-style]")).toBeNull();
  });
});
