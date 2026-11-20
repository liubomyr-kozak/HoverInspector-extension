import { afterEach, describe, expect, it } from "vitest";
import { elementLabel } from "../dom";

const mount = (html: string): Element => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as Element;
};

describe("elementLabel", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("names a card by its heading", () => {
    const card = mount("<a href='#'><span>Shared</span><h3>Splash House</h3><p>Country Thunder</p></a>");
    expect(elementLabel(card)).toBe("Splash House");
  });

  it("separates words of nested elements when there is no heading", () => {
    const row = mount("<div>Country Thunder<span>0</span> Upcoming events</div>");
    expect(elementLabel(row)).toBe("Country Thunder 0 Upcoming events");
  });

  it("separates sibling elements without whitespace between them", () => {
    const card = mount("<a href='#'><span>Shared</span><span>Splash House</span></a>");
    expect(elementLabel(card)).toBe("Shared Splash House");
  });

  it("prefers aria-label over a heading", () => {
    const card = mount("<a href='#' aria-label='Open venue'><h3>Splash House</h3></a>");
    expect(elementLabel(card)).toBe("Open venue");
  });

  it("uses the title of a container whose text is too long", () => {
    const row = mount(`<div title='Venue row'><span>${"word ".repeat(20)}</span><span>more</span></div>`);
    expect(elementLabel(row)).toBe("Venue row");
  });

  it("keeps a clean button text and ignores its title", () => {
    const button = mount("<button title='Saves the form'>Save</button>");
    expect(elementLabel(button)).toBe("Save");
  });

  it("is the same on every call", () => {
    const card = mount("<a href='#'><span>Shared</span><h3>Splash House</h3></a>");
    expect(elementLabel(card)).toBe(elementLabel(card));
  });
});
