import { getEditableRoot } from "@entrypoints/content/modules/PopupContainer/AutomationScenarios/utils/recordingUtils";
import { fillField, setEditableText } from "@entrypoints/shared/utils/setNativeValue";
import { RandomValueField } from "../types";
import { elementLabel, isInputElement, isSensitiveField, isTextAreaElement } from "./dom";

/** Input types a person types text into, so a remembered or random value makes sense there */
const HELPER_INPUT_TYPES = ["text", "search", "email", "tel", "url", "number"];

/** Fields named like secrets are not remembered, even when they are plain text inputs */
const SECRET_NAME = /token|secret|passw|passcode|pwd|\bpin\b|cvv|cvc|card|iban|\bssn\b|\botp\b|api.?key/i;

/** A text input, a textarea or the root of a contenteditable editor */
export type HelperField = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

const isValueField = (field: HelperField): field is HTMLInputElement | HTMLTextAreaElement =>
  isInputElement(field) || isTextAreaElement(field);

const inputTypeOf = (field: HTMLInputElement): string => (field.getAttribute("type") || "text").toLowerCase();

/**
 * The text field a helper may be shown for, or null (a read-only, disabled, password or non-text control,
 * or a field that holds card data or a one-time code). Works for fields inside same-origin iframes.
 */
export function helperFieldOf(target: EventTarget | null): HelperField | null {
  if (isInputElement(target)) {
    if (target.disabled || target.readOnly || !HELPER_INPUT_TYPES.includes(inputTypeOf(target))) return null;
    return isSensitiveField(target) ? null : target;
  }
  if (isTextAreaElement(target)) return target.disabled || target.readOnly ? null : target;
  if (typeof target !== "object" || target === null || (target as Node).nodeType !== Node.ELEMENT_NODE) return null;
  // Focus lands on the editor's root; a click inside it may report an inner node
  const editable = getEditableRoot(target as Element);
  return editable &&
    editable.getAttribute("aria-readonly") !== "true" &&
    editable.getAttribute("aria-disabled") !== "true"
    ? editable
    : null;
}

/** What the field holds now */
export function fieldValueOf(field: HelperField): string {
  return isValueField(field) ? field.value : (field.innerText ?? field.textContent ?? "").trim();
}

/** Puts `value` into the field so the page and its framework (React, Vue, an editor) see it typed */
export function applyFieldValue(field: HelperField, value: string): void {
  if (isValueField(field)) {
    fillField(field, value);
    field.focus();
  } else {
    setEditableText(field, value);
  }
}

const nameOf = (field: HelperField): string => (isValueField(field) ? field.name : field.getAttribute("name") || "");

const nameHints = (field: HelperField): string =>
  [
    nameOf(field),
    field.id,
    field.getAttribute("aria-label"),
    field.getAttribute("placeholder"),
    field.getAttribute("autocomplete"),
  ]
    .filter(Boolean)
    .join(" ");

/**
 * Whether what is typed here may be kept: not a field named like a secret and not one that asks not to be
 * completed. The helper still offers random values for those.
 */
export function isRememberable(field: HelperField): boolean {
  if (isSensitiveField(field)) return false;
  if ((field.getAttribute("autocomplete") || "").toLowerCase() === "off") return false;
  return !SECRET_NAME.test(`${nameHints(field)} ${elementLabel(field)}`);
}

// A srcdoc or about:blank frame reports "null" as its location's origin; its window has the page's
const originOf = (field: HelperField): string => field.ownerDocument.defaultView?.origin ?? window.location.origin;

/**
 * Identifies a field across page loads: the site, its name or id and its label. Not the XPath, which
 * changes whenever a single-page app renders the form a little differently.
 */
export function fieldKeyOf(field: HelperField): string {
  return [originOf(field), nameOf(field) || field.id, elementLabel(field)].join("|");
}

const numberAttribute = (value: string | null): number | undefined => {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** What the page says about a field, for the random value generator */
export function randomFieldOf(field: HelperField): RandomValueField {
  const hint = `${nameHints(field)} ${elementLabel(field)}`;
  if (isInputElement(field)) {
    return {
      type: inputTypeOf(field),
      hint,
      maxLength: field.maxLength >= 0 ? field.maxLength : undefined,
      minLength: field.minLength >= 0 ? field.minLength : undefined,
      min: numberAttribute(field.getAttribute("min")),
      max: numberAttribute(field.getAttribute("max")),
    };
  }
  if (isTextAreaElement(field)) {
    return {
      type: "text",
      hint,
      isTextarea: true,
      maxLength: field.maxLength >= 0 ? field.maxLength : undefined,
      minLength: field.minLength >= 0 ? field.minLength : undefined,
    };
  }
  // An editor is multi-line unless it says otherwise
  return { type: "text", hint, isTextarea: field.getAttribute("aria-multiline") !== "false" };
}
