/**
 * DOM helpers for live watching. Kept small and synchronous: they run inside page event listeners.
 */

const LABEL_MAX_LENGTH = 40;

/*
 * Element type checks by name, not `instanceof`: a field inside a same-origin iframe is built by that frame's
 * HTMLInputElement, so `instanceof HTMLInputElement` of the top window is false for it.
 */
const isElementNode = (value: unknown): value is Element =>
  typeof value === "object" && value !== null && (value as Node).nodeType === Node.ELEMENT_NODE;
export const isInputElement = (value: unknown): value is HTMLInputElement =>
  isElementNode(value) && value.localName === "input";
export const isTextAreaElement = (value: unknown): value is HTMLTextAreaElement =>
  isElementNode(value) && value.localName === "textarea";
const isSelectElement = (value: unknown): value is HTMLSelectElement =>
  isElementNode(value) && value.localName === "select";

/** Marks the field helper's icon button, so the capture script (a separate bundle) can find it */
export const FIELD_HELPER_ATTRIBUTE = "data-hi-field-helper";
const FIELD_HELPER_MENU_KEYS = ["Escape", "Enter", "ArrowUp", "ArrowDown"];

/**
 * Whether a key pressed in a page field drives the field helper (Alt+Down opens its menu; arrows, Enter and
 * Esc work in the open menu). Those keys are the helper's, not steps of the user's flow on the page.
 */
export function isFieldHelperKey(e: KeyboardEvent): boolean {
  const icon = document.querySelector("hover-inspector")?.shadowRoot?.querySelector(`[${FIELD_HELPER_ATTRIBUTE}]`);
  if (!icon) return false;
  if (e.key === "ArrowDown" && e.altKey) return true;
  return icon.getAttribute("aria-expanded") === "true" && FIELD_HELPER_MENU_KEYS.includes(e.key);
}

/** Whether the event happened in the extension's own UI (the shadow host is the target seen from the page) */
export function isExtensionTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest("hover-inspector");
}

const ACTIONABLE_SELECTOR =
  'a[href], button, input, label, summary, [role="button"], [role="link"], [role="checkbox"], [role="menuitem"], ' +
  '[role="tab"], [role="radio"], [role="switch"], [role="option"], [onclick]';

/**
 * Whether a click on this element is an action worth learning (a button, a link, a tab...). Clicks on plain
 * text or empty space (selecting text, closing a popup) would only add noise to the patterns.
 */
export function isActionableElement(element: Element): boolean {
  if (element.matches(ACTIONABLE_SELECTOR)) return true;
  // Custom widgets built from <div>s usually show a pointer
  return window.getComputedStyle(element).cursor === "pointer";
}

/** The first element found by any of the locators, or null */
export function findElementByXPaths(xpath: string, alternativeXpaths: string[] = []): Element | null {
  for (const candidate of [xpath, ...alternativeXpaths]) {
    if (!candidate) continue;
    try {
      const node = document.evaluate(candidate, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
      if (node instanceof Element) return node;
    } catch {
      // A locator that is not valid on this page: try the next one
    }
  }
  return null;
}

const collapse = (text: string | null | undefined) => (text || "").replace(/\s+/g, " ").trim();
const clean = (text: string | null | undefined) => collapse(text).slice(0, LABEL_MAX_LENGTH);

const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const SKIPPED_TEXT_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT"]);

/**
 * The text of an element with a space wherever one element ends and another begins. textContent glues them
 * ("Shared" + "Splash House" becomes "SharedSplash House"); innerText would fix that but forces a layout inside
 * a click handler. The result is stable between clicks on the same element.
 */
function joinedText(element: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent || "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || SKIPPED_TEXT_TAGS.has((node as Element).tagName)) return;
    node.childNodes.forEach(walk);
    parts.push(" ");
  };
  element.childNodes.forEach(walk);
  return collapse(parts.join(" "));
}

/** The name of a large clickable container (a card, a row): its heading, else its title when the text is long */
function containerLabel(element: Element, text: string): string {
  const heading = Array.from(element.querySelectorAll(HEADING_SELECTOR))
    .map((node) => clean(joinedText(node)))
    .find(Boolean);
  if (heading) return heading;
  return text.length > LABEL_MAX_LENGTH ? clean(element.getAttribute("title")) : "";
}

/** A short human name for an element: its accessible name, visible text, placeholder or field name */
export function elementLabel(element: Element): string {
  const labelledBy = element.getAttribute("aria-labelledby");
  const labelledElement = labelledBy ? element.ownerDocument.getElementById(labelledBy.split(" ")[0]) : null;
  const labelledText = labelledElement ? clean(joinedText(labelledElement)) : "";
  const label =
    isInputElement(element) || isTextAreaElement(element) || isSelectElement(element) ? element.labels?.[0]
      : undefined;
  // A <label> that wraps its field also holds the field's text (the options of a <select>): use its own text
  const fieldLabel = label
    ? clean(
        Array.from(label.childNodes)
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join(" "),
      ) || clean(joinedText(label))
    : "";
  const isTextField = isInputElement(element) || isTextAreaElement(element);
  const text = isTextField ? "" : joinedText(element);
  return (
    clean(element.getAttribute("aria-label")) ||
    labelledText ||
    fieldLabel ||
    clean(element.getAttribute("placeholder")) ||
    containerLabel(element, text) ||
    clean(text) ||
    clean(element.getAttribute("title")) ||
    clean(element.getAttribute("name")) ||
    element.tagName.toLowerCase()
  );
}

/** Fields whose content must never be kept, even in memory: passwords, card data, one-time codes */
export function isSensitiveField(element: Element): boolean {
  if (!isInputElement(element)) return false;
  if (element.type === "password") return true;
  const autocomplete = (element.getAttribute("autocomplete") || "").toLowerCase();
  return autocomplete.startsWith("cc-") || autocomplete === "one-time-code" || autocomplete.includes("password");
}
