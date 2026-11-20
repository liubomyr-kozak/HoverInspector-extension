/**
 * Sets a form control value in a way that frameworks tracking the value (React, Vue...) notice.
 * It does not dispatch events: see fillField for a complete fill.
 */
export function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const prototype = Object.getPrototypeOf(element);
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (setter) {
    setter.call(element, value);
  } else {
    element.value = value;
  }
}

/** The event constructors of the element's own window, so a page in a same-origin iframe gets its own events */
const eventsOf = (element: Element) => {
  const view = element.ownerDocument.defaultView;
  return { InputEventOf: view?.InputEvent ?? InputEvent, EventOf: view?.Event ?? Event };
};

/**
 * Fills a text field like a person pasting into it: the value, then `input` and `change`, so the page's
 * validation, counters and "required" messages update.
 */
export function fillField(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const { InputEventOf, EventOf } = eventsOf(element);
  setNativeValue(element, value);
  element.dispatchEvent(new InputEventOf("input", { bubbles: true, inputType: "insertReplacementText", data: value }));
  element.dispatchEvent(new EventOf("change", { bubbles: true }));
}

const normalizeText = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Replaces the text of a contenteditable editor the way typing would: select everything and insert, so
 * editors that listen to beforeinput/input (ProseMirror, Slate, Lexical...) update their own state. When
 * the browser refuses the command, sets the text and sends `input` instead. Works in same-origin iframes.
 */
export function setEditableText(element: HTMLElement, value: string) {
  const doc = element.ownerDocument;
  element.focus();
  const selection = doc.getSelection();
  const range = doc.createRange();
  range.selectNodeContents(element);
  selection?.removeAllRanges();
  selection?.addRange(range);
  let inserted = false;
  try {
    // execCommand is deprecated but is still the only way to type into an editor the way the user does
    inserted = value ? doc.execCommand("insertText", false, value) : doc.execCommand("delete");
  } catch {
    inserted = false;
  }
  if (!inserted || normalizeText(element.innerText ?? element.textContent ?? "") !== normalizeText(value)) {
    element.textContent = value;
    const { InputEventOf } = eventsOf(element);
    element.dispatchEvent(new InputEventOf("input", { bubbles: true, inputType: "insertText", data: value }));
  }
}
