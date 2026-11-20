import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyFieldValue,
  fieldKeyOf,
  fieldValueOf,
  helperFieldOf,
  isRememberable,
  randomFieldOf,
} from "../fieldHelper";

const mount = (html: string): HTMLInputElement | HTMLTextAreaElement => {
  document.body.innerHTML = html;
  return document.querySelector("input, textarea") as HTMLInputElement | HTMLTextAreaElement;
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("helperFieldOf", () => {
  it("accepts text-like fields only", () => {
    expect(helperFieldOf(mount('<input type="text" />'))).not.toBeNull();
    expect(helperFieldOf(mount("<input />"))).not.toBeNull();
    expect(helperFieldOf(mount("<textarea></textarea>"))).not.toBeNull();
    expect(helperFieldOf(mount('<input type="checkbox" />'))).toBeNull();
    expect(helperFieldOf(mount('<input type="date" />'))).toBeNull();
    expect(helperFieldOf(mount('<input type="password" />'))).toBeNull();
    expect(helperFieldOf(mount('<input autocomplete="cc-number" />'))).toBeNull();
    expect(helperFieldOf(mount('<input type="email" />'))).not.toBeNull();
    expect(helperFieldOf(mount('<input type="number" />'))).not.toBeNull();
    expect(helperFieldOf(mount("<input disabled />"))).toBeNull();
    expect(helperFieldOf(mount("<input readonly />"))).toBeNull();
    expect(helperFieldOf(document.body)).toBeNull();
    expect(helperFieldOf(null)).toBeNull();
  });

  it("offers the helper on fields it does not remember", () => {
    const field = mount('<input autocomplete="off" aria-label="Venue configuration name" />');
    expect(helperFieldOf(field)).toBe(field);
    expect(isRememberable(field)).toBe(false);
  });

  it("takes the root of a contenteditable editor, also from a node inside it", () => {
    document.body.innerHTML =
      '<div id="editor" contenteditable="true"><p><b>Hello</b></p></div><div contenteditable="true" aria-readonly="true"></div>';
    const editor = document.getElementById("editor")!;
    expect(helperFieldOf(editor)).toBe(editor);
    expect(helperFieldOf(editor.querySelector("b"))).toBe(editor);
    expect(helperFieldOf(document.querySelector('[aria-readonly="true"]'))).toBeNull();
  });

  it("works for fields inside a same-origin iframe", () => {
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.body.innerHTML = '<input name="venue" /><input autocomplete="cc-number" /><textarea></textarea>';
    const [venue, card] = Array.from(doc.querySelectorAll("input"));
    // Built by the frame's own HTMLInputElement, not the top window's
    expect(venue instanceof HTMLInputElement).toBe(false);
    expect(helperFieldOf(venue)).toBe(venue);
    expect(helperFieldOf(card)).toBeNull();
    expect(helperFieldOf(doc.querySelector("textarea"))).not.toBeNull();
    expect(isRememberable(card)).toBe(false);
    expect(randomFieldOf(doc.querySelector("textarea")!).isTextarea).toBe(true);
  });
});

describe("applyFieldValue", () => {
  it("fills an input with input and change events", () => {
    const field = mount('<input type="email" />');
    const events: string[] = [];
    field.addEventListener("input", () => events.push("input"));
    field.addEventListener("change", () => events.push("change"));
    applyFieldValue(field, "user.1@example.com");
    expect(field.value).toBe("user.1@example.com");
    expect(events).toEqual(["input", "change"]);
    expect(document.activeElement).toBe(field);
  });

  it("fills an input in an iframe with the frame's own events", () => {
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.body.innerHTML = "<textarea></textarea>";
    const field = doc.querySelector("textarea")!;
    const onInput = vi.fn();
    field.addEventListener("input", onInput);
    applyFieldValue(field, "Hello");
    expect(field.value).toBe("Hello");
    expect(onInput).toHaveBeenCalledOnce();
    expect(onInput.mock.calls[0][0]).toBeInstanceOf((frame.contentWindow as Window & typeof globalThis).InputEvent);
  });

  it("replaces the text of a contenteditable editor", () => {
    document.body.innerHTML = '<div contenteditable="true"><p>Old</p></div>';
    const editor = document.querySelector<HTMLElement>("[contenteditable]")!;
    const onInput = vi.fn();
    editor.addEventListener("input", onInput);
    applyFieldValue(editor, "New text");
    expect(fieldValueOf(editor)).toBe("New text");
    expect(onInput).toHaveBeenCalled();
  });
});

describe("isRememberable", () => {
  it("refuses passwords, cards, codes, secrets and fields that ask not to be completed", () => {
    expect(isRememberable(mount('<input type="text" name="venue" />'))).toBe(true);
    expect(isRememberable(mount('<input type="password" />'))).toBe(false);
    expect(isRememberable(mount('<input autocomplete="cc-number" />'))).toBe(false);
    expect(isRememberable(mount('<input autocomplete="one-time-code" />'))).toBe(false);
    expect(isRememberable(mount('<input autocomplete="off" />'))).toBe(false);
    expect(isRememberable(mount('<input name="apiToken" />'))).toBe(false);
    expect(isRememberable(mount('<input id="client_secret" />'))).toBe(false);
    expect(isRememberable(mount('<input aria-label="Card holder" />'))).toBe(false);
  });
});

describe("fieldKeyOf", () => {
  it("is the same for the same field and differs between fields", () => {
    const first = fieldKeyOf(mount('<input name="a" aria-label="Venue configuration name" />'));
    expect(fieldKeyOf(mount('<input name="a" aria-label="Venue configuration name" />'))).toBe(first);
    expect(fieldKeyOf(mount('<input name="b" aria-label="Venue configuration name" />'))).not.toBe(first);
    expect(first).toContain("Venue configuration name");
  });
});

describe("randomFieldOf", () => {
  it("reads the limits the page sets", () => {
    const info = randomFieldOf(mount('<input type="number" min="2" max="8" />'));
    expect(info).toMatchObject({ type: "number", min: 2, max: 8 });
    const text = randomFieldOf(mount('<input maxlength="50" aria-label="Venue configuration name" />'));
    expect(text.maxLength).toBe(50);
    expect(text.hint).toContain("Venue configuration name");
    expect(randomFieldOf(mount("<input />")).maxLength).toBeUndefined();
    expect(randomFieldOf(mount('<textarea maxlength="20"></textarea>'))).toMatchObject({
      isTextarea: true,
      maxLength: 20,
    });
  });
});
