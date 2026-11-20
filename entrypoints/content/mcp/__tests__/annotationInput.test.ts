import { describe, expect, it } from "vitest";

import { AnnotationTone } from "@entrypoints/core/mcp/types";

import { MAX_ANNOTATION_ITEMS, MAX_LABEL_LENGTH, parseAnnotationItems } from "../annotationInput";

describe("parseAnnotationItems", () => {
  it("reads element and point items with their defaults", () => {
    const { requests, invalid } = parseAnnotationItems([
      { selector: " .card ", label: "  Card  " },
      { xpath: "//button", all: true, tone: "error" },
      { x: 10, y: 20, label: "Note" },
    ]);
    expect(invalid).toEqual([]);
    expect(requests.map(({ request }) => request)).toEqual([
      { kind: "element", selector: ".card", xpath: undefined, all: false, label: "Card", tone: AnnotationTone.HIGHLIGHT, box: true, showSize: false, arrow: false },
      { kind: "element", selector: undefined, xpath: "//button", all: true, label: undefined, tone: AnnotationTone.ERROR, box: true, showSize: false, arrow: false },
      { kind: "point", x: 10, y: 20, label: "Note", tone: AnnotationTone.HIGHLIGHT },
    ]);
  });

  it("reports bad items by index and keeps the good ones", () => {
    const { requests, invalid } = parseAnnotationItems([
      "nope",
      { selector: "a", xpath: "//a" },
      { x: 1, y: 2 },
      { selector: "a", tone: "purple" },
      { selector: "a", label: 5 },
      {},
      { selector: "p" },
    ]);
    expect(requests.map(({ index }) => index)).toEqual([6]);
    expect(invalid.map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(invalid[2].reason).toContain("label");
  });

  it("reads size, arrow and free-arrow items", () => {
    const { requests, invalid } = parseAnnotationItems([
      { selector: "#a", showSize: true },
      { selector: "#a", arrowFrom: { x: 10, y: 20 }, box: false, label: "Here" },
      { from: { x: 1, y: 2 }, to: { x: 30, y: 40 }, label: "Look" },
    ]);
    expect(invalid).toEqual([]);
    expect(requests[0].request).toMatchObject({ kind: "element", showSize: true, box: true, arrow: false });
    expect(requests[1].request).toMatchObject({ kind: "element", arrow: true, box: false, arrowFrom: { x: 10, y: 20 } });
    expect(requests[2].request).toEqual({ kind: "arrow", from: { x: 1, y: 2 }, to: { x: 30, y: 40 }, label: "Look", tone: AnnotationTone.HIGHLIGHT });
  });

  it("rejects arrows and boxes that would draw nothing or have bad points", () => {
    const { invalid } = parseAnnotationItems([
      { selector: "#a", box: false },
      { selector: "#a", arrowFrom: { x: "1", y: 2 } },
      { from: { x: 1, y: 2 } },
    ]);
    expect(invalid.map(({ index }) => index)).toEqual([0, 1, 2]);
  });

  it("cuts long labels", () => {
    const [{ request }] = parseAnnotationItems([{ selector: "a", label: "x".repeat(500) }]).requests;
    expect(request.label).toHaveLength(MAX_LABEL_LENGTH);
  });

  it("fails on a missing, empty or oversized list", () => {
    expect(() => parseAnnotationItems(undefined)).toThrow("non-empty");
    expect(() => parseAnnotationItems([])).toThrow("non-empty");
    expect(() => parseAnnotationItems(Array.from({ length: MAX_ANNOTATION_ITEMS + 1 }, () => ({ selector: "a" })))).toThrow(
      `At most ${MAX_ANNOTATION_ITEMS}`,
    );
  });
});
