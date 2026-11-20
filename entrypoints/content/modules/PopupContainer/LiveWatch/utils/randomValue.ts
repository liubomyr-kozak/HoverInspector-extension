import { RandomValueField, RandomValueKind } from "../types";

const ADJECTIVES = ["Quiet", "Bright", "Rapid", "Golden", "Silver", "Calm", "Bold", "Lucky", "Swift", "Amber"];
const NOUNS = ["Harbor", "Garden", "Summit", "River", "Studio", "Meadow", "Bridge", "Canyon", "Market", "Lagoon"];
const SENTENCES = [
  "The quick brown fox jumps over the lazy dog.",
  "Pack my box with five dozen liquor jugs.",
  "Sphinx of black quartz, judge my vow.",
  "How vexingly quick daft zebras jump.",
];

/** A longer value than this is rarely wanted in a test field, even when the page allows more */
const DEFAULT_MAX_LENGTH = 60;

type Random = () => number;

const pick = <T>(items: readonly T[], random: Random): T => items[Math.floor(random() * items.length)];
const digits = (count: number, random: Random): string =>
  Array.from({ length: count }, () => Math.floor(random() * 10)).join("");

/** The input types that accept one shape of value only: anything else is rejected or emptied by the browser */
const STRICT_TYPE_KINDS: Record<string, RandomValueKind> = {
  email: RandomValueKind.EMAIL,
  tel: RandomValueKind.PHONE,
  url: RandomValueKind.URL,
  number: RandomValueKind.NUMBER,
};

/** Decides what kind of value a field wants, from its type first and its words second */
export function randomValueKind(field: RandomValueField): RandomValueKind {
  const strict = STRICT_TYPE_KINDS[field.type];
  if (strict) return strict;
  const hint = field.hint.toLowerCase();
  if (/e-?mail/.test(hint)) return RandomValueKind.EMAIL;
  if (/phone|mobile|\btel\b/.test(hint)) return RandomValueKind.PHONE;
  if (/\burl\b|website|link/.test(hint)) return RandomValueKind.URL;
  if (/zip|postal|post code/.test(hint)) return RandomValueKind.POSTAL_CODE;
  if (/name|title/.test(hint)) return RandomValueKind.NAME;
  return field.isTextarea ? RandomValueKind.LONG_TEXT : RandomValueKind.TEXT;
}

/** Kinds offered for a plain text field after the one its words suggest */
const TEXT_FIELD_KINDS = [
  RandomValueKind.TEXT,
  RandomValueKind.NAME,
  RandomValueKind.EMAIL,
  RandomValueKind.NUMBER,
  RandomValueKind.PHONE,
  RandomValueKind.URL,
];

/**
 * The kinds of random value a field may take, the best guess first. An email, phone, URL or number input
 * takes its own kind only; a text field takes any, and a multi-line one long text too.
 */
export function randomValueKinds(field: RandomValueField): RandomValueKind[] {
  const strict = STRICT_TYPE_KINDS[field.type];
  if (strict) return [strict];
  const others = field.isTextarea ? [RandomValueKind.LONG_TEXT, ...TEXT_FIELD_KINDS] : TEXT_FIELD_KINDS;
  return [...new Set([randomValueKind(field), ...others])];
}

function numberValue(field: RandomValueField, random: Random): string {
  const min = Number.isFinite(field.min) ? Math.ceil(field.min as number) : 1;
  const max = Number.isFinite(field.max) ? Math.floor(field.max as number) : Math.max(min, 1000);
  if (max <= min) return String(min);
  return String(min + Math.floor(random() * (max - min + 1)));
}

function rawValue(kind: RandomValueKind, field: RandomValueField, random: Random): string {
  switch (kind) {
    case RandomValueKind.EMAIL:
      return `user.${digits(5, random)}@example.com`;
    case RandomValueKind.PHONE:
      return `+1555${digits(7, random)}`;
    case RandomValueKind.URL:
      return `https://example.com/${pick(NOUNS, random).toLowerCase()}-${digits(3, random)}`;
    case RandomValueKind.NUMBER:
      return numberValue(field, random);
    case RandomValueKind.POSTAL_CODE:
      return digits(5, random);
    case RandomValueKind.NAME:
      return `${pick(ADJECTIVES, random)} ${pick(NOUNS, random)} ${digits(3, random)}`;
    case RandomValueKind.LONG_TEXT:
      return `${pick(SENTENCES, random)} ${pick(SENTENCES, random)}`;
    default:
      return `Sample text ${digits(4, random)}`;
  }
}

/**
 * A value of `kind` the field would accept: within its length limits, a number within min and max. A
 * `pattern` attribute is not tried to match; the user can pick again.
 */
export function randomValueOfKind(
  kind: RandomValueKind,
  field: RandomValueField,
  random: Random = Math.random,
): string {
  let value = rawValue(kind, field, random);
  // A number is chosen inside min and max; cutting its digits would leave that range
  if (kind !== RandomValueKind.NUMBER) {
    const limit = field.maxLength !== undefined && field.maxLength >= 0 ? field.maxLength : DEFAULT_MAX_LENGTH;
    // A cut sentence must not end in a space: the page may trim it and the length check would differ
    if (value.length > limit) value = value.slice(0, limit).trimEnd();
    if (field.minLength !== undefined && value.length < field.minLength) {
      value = value.padEnd(field.minLength, "x").slice(0, limit);
    }
  }
  return value;
}

/** A value of the kind the field most likely wants (see randomValueKind) */
export function randomFieldValue(field: RandomValueField, random: Random = Math.random): string {
  return randomValueOfKind(randomValueKind(field), field, random);
}
