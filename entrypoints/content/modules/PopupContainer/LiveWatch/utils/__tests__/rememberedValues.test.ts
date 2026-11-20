import { beforeEach, describe, expect, it, vi } from "vitest";

const stores = vi.hoisted(() => ({ local: {} as Record<string, unknown>, session: {} as Record<string, unknown> }));

vi.mock("wxt/browser", () => {
  const area = (items: Record<string, unknown>) => ({
    get: async (key: string) => (key in items ? { [key]: items[key] } : {}),
    set: async (values: Record<string, unknown>) => void Object.assign(items, values),
    remove: async (key: string) => void delete items[key],
  });
  return { browser: { storage: { local: area(stores.local), session: area(stores.session) } } };
});

import {
  addRemembered,
  FIELD_LIMIT,
  loadRemembered,
  mergeRemembered,
  REMEMBERED_VALUES_KEY,
  sanitizeRemembered,
  saveRemembered,
  suggestionsFor,
  VALUE_MAX_LENGTH,
  VALUES_PER_FIELD,
} from "../../rememberedValues";

describe("addRemembered", () => {
  it("keeps the newest value last and never twice", () => {
    let values = addRemembered({}, "f", "a");
    values = addRemembered(values, "f", "b");
    values = addRemembered(values, "f", "a");
    expect(values).toEqual({ f: ["b", "a"] });
  });

  it("does not change the store for an empty, too long or repeated value", () => {
    const values = { f: ["a"] };
    expect(addRemembered(values, "f", "  ")).toBe(values);
    expect(addRemembered(values, "f", "x".repeat(VALUE_MAX_LENGTH + 1))).toBe(values);
    expect(addRemembered(values, "f", "a")).toBe(values);
    expect(addRemembered(values, "", "b")).toBe(values);
  });

  it("keeps a few values per field and drops the least recently used fields", () => {
    let values = {};
    for (let i = 0; i < VALUES_PER_FIELD + 2; i++) values = addRemembered(values, "f", `v${i}`);
    expect((values as Record<string, string[]>).f).toHaveLength(VALUES_PER_FIELD);
    expect((values as Record<string, string[]>).f.at(-1)).toBe(`v${VALUES_PER_FIELD + 1}`);

    let many = {};
    for (let i = 0; i < FIELD_LIMIT + 3; i++) many = addRemembered(many, `k${i}`, "v");
    const keys = Object.keys(many);
    expect(keys).toHaveLength(FIELD_LIMIT);
    expect(keys[0]).toBe("k3");
  });
});

describe("sanitizeRemembered", () => {
  it("drops everything that is not a list of short strings", () => {
    expect(sanitizeRemembered(null)).toEqual({});
    expect(sanitizeRemembered([1])).toEqual({});
    expect(sanitizeRemembered({ a: "x", b: [1, "ok", "", null], c: [] })).toEqual({ b: ["ok"] });
  });
});

describe("suggestionsFor", () => {
  it("lists the newest first and leaves out the text already in the field", () => {
    expect(suggestionsFor({ f: ["a", "b", "c"] }, "f", "b")).toEqual(["c", "a"]);
    expect(suggestionsFor({}, "f", "")).toEqual([]);
  });
});

describe("storage routing", () => {
  beforeEach(() => {
    Object.keys(stores.local).forEach((key) => delete stores.local[key]);
    Object.keys(stores.session).forEach((key) => delete stores.session[key]);
  });

  it("keeps values in memory only while the backup is off", async () => {
    await saveRemembered(false, { f: ["a"] });
    expect(stores.session[REMEMBERED_VALUES_KEY]).toEqual({ f: ["a"] });
    expect(stores.local[REMEMBERED_VALUES_KEY]).toBeUndefined();
    expect(await loadRemembered(false)).toEqual({ f: ["a"] });
  });

  it("writes to storage.local, where the backup finds them, while it is on", async () => {
    await saveRemembered(true, { f: ["a"] });
    expect(stores.local[REMEMBERED_VALUES_KEY]).toEqual({ f: ["a"] });
    expect(stores.session[REMEMBERED_VALUES_KEY]).toBeUndefined();
  });

  it("moves session values into the backup store when the backup is turned on", async () => {
    stores.local[REMEMBERED_VALUES_KEY] = { f: ["old"], g: ["x"] };
    stores.session[REMEMBERED_VALUES_KEY] = { f: ["new"] };
    const loaded = await loadRemembered(true);
    expect(loaded).toEqual({ g: ["x"], f: ["old", "new"] });
    expect(stores.local[REMEMBERED_VALUES_KEY]).toEqual(loaded);
    expect(stores.session[REMEMBERED_VALUES_KEY]).toBeUndefined();
  });

  it("ignores a malformed stored value", async () => {
    stores.local[REMEMBERED_VALUES_KEY] = "broken";
    expect(await loadRemembered(true)).toEqual({});
  });
});

describe("mergeRemembered", () => {
  it("puts the newer values last", () => {
    expect(mergeRemembered({ f: ["a"] }, { f: ["b"] })).toEqual({ f: ["a", "b"] });
  });
});
