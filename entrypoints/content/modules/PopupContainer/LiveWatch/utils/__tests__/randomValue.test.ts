import { describe, expect, it } from "vitest";
import { RandomValueKind } from "../../types";
import { randomFieldValue, randomValueKind, randomValueKinds, randomValueOfKind } from "../randomValue";

const field = (overrides: Partial<Parameters<typeof randomFieldValue>[0]> = {}) => ({
  type: "text",
  hint: "",
  ...overrides,
});
const fixed = () => 0.5;

describe("randomValueKind", () => {
  it("goes by the input type first", () => {
    expect(randomValueKind(field({ type: "email", hint: "name" }))).toBe(RandomValueKind.EMAIL);
    expect(randomValueKind(field({ type: "tel" }))).toBe(RandomValueKind.PHONE);
    expect(randomValueKind(field({ type: "url" }))).toBe(RandomValueKind.URL);
    expect(randomValueKind(field({ type: "number" }))).toBe(RandomValueKind.NUMBER);
  });

  it("reads the words around a plain text field", () => {
    expect(randomValueKind(field({ hint: "Venue configuration name" }))).toBe(RandomValueKind.NAME);
    expect(randomValueKind(field({ hint: "Work E-mail" }))).toBe(RandomValueKind.EMAIL);
    expect(randomValueKind(field({ hint: "ZIP code" }))).toBe(RandomValueKind.POSTAL_CODE);
    expect(randomValueKind(field({ hint: "notes" }))).toBe(RandomValueKind.TEXT);
    expect(randomValueKind(field({ hint: "notes", isTextarea: true }))).toBe(RandomValueKind.LONG_TEXT);
  });
});

describe("randomFieldValue", () => {
  it("makes a value of the right shape", () => {
    expect(randomFieldValue(field({ type: "email" }), fixed)).toMatch(/^user\.\d{5}@example\.com$/);
    expect(randomFieldValue(field({ type: "tel" }), fixed)).toMatch(/^\+1555\d{7}$/);
    expect(randomFieldValue(field({ hint: "name" }), fixed)).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \d{3}$/);
  });

  it("stays inside the length limits", () => {
    const short = randomFieldValue(field({ hint: "name", maxLength: 5 }), fixed);
    expect(short.length).toBeLessThanOrEqual(5);
    // Cut at a word end, the trailing space goes
    expect(short).toBe(short.trimEnd());
    expect(randomFieldValue(field({ hint: "name", minLength: 40 }), fixed).length).toBeGreaterThanOrEqual(40);
    expect(randomFieldValue(field({ isTextarea: true }), fixed).length).toBeLessThanOrEqual(60);
  });

  it("picks a number between min and max, ends included", () => {
    const low = randomFieldValue(field({ type: "number", min: 3, max: 9 }), () => 0);
    const high = randomFieldValue(field({ type: "number", min: 3, max: 9 }), () => 0.999);
    expect([low, high]).toEqual(["3", "9"]);
    expect(randomFieldValue(field({ type: "number", min: 7, max: 7 }), fixed)).toBe("7");
  });
});

describe("randomValueKinds", () => {
  it("offers only the kind an email, phone, URL or number input accepts", () => {
    expect(randomValueKinds(field({ type: "email", hint: "name" }))).toEqual([RandomValueKind.EMAIL]);
    expect(randomValueKinds(field({ type: "number" }))).toEqual([RandomValueKind.NUMBER]);
    expect(randomValueKinds(field({ type: "tel" }))).toEqual([RandomValueKind.PHONE]);
    expect(randomValueKinds(field({ type: "url" }))).toEqual([RandomValueKind.URL]);
  });

  it("puts the best guess first for a text field and lists each kind once", () => {
    const kinds = randomValueKinds(field({ hint: "Contact e-mail" }));
    expect(kinds[0]).toBe(RandomValueKind.EMAIL);
    expect(kinds).toContain(RandomValueKind.TEXT);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(randomValueKinds(field({ isTextarea: true }))[0]).toBe(RandomValueKind.LONG_TEXT);
    expect(randomValueKinds(field())).not.toContain(RandomValueKind.LONG_TEXT);
  });
});

describe("randomValueOfKind", () => {
  it("makes the asked kind within the field's limits", () => {
    expect(randomValueOfKind(RandomValueKind.EMAIL, field({ hint: "name" }), fixed)).toMatch(/@example\.com$/);
    expect(randomValueOfKind(RandomValueKind.LONG_TEXT, field({ maxLength: 10 }), fixed).length).toBeLessThanOrEqual(
      10,
    );
  });
});
