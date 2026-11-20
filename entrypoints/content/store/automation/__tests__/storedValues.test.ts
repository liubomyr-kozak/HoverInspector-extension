import { describe, expect, it } from "vitest";

import automationReducer, { automationActions } from "../automation.slice";

const start = () => automationReducer(undefined, { type: "init" });

describe("stored values of getText steps", () => {
  it("remembers which keys hold a password", () => {
    const state = automationReducer(start(), automationActions.setStoredValue({ key: "pass", value: "x", secret: true }));
    expect(state.storedValues.pass).toBe("x");
    expect(state.secretStoredKeys).toEqual(["pass"]);
  });

  it("forgets the mark when the key is read again from a normal element", () => {
    let state = automationReducer(start(), automationActions.setStoredValue({ key: "v", value: "x", secret: true }));
    state = automationReducer(state, automationActions.setStoredValue({ key: "v", value: "Title" }));
    expect(state.secretStoredKeys).toEqual([]);
  });

  it("clears the mark with the value", () => {
    let state = automationReducer(start(), automationActions.setStoredValue({ key: "v", value: "x", secret: true }));
    state = automationReducer(state, automationActions.clearStoredValue("v"));
    expect(state.secretStoredKeys).toEqual([]);
    state = automationReducer(state, automationActions.setStoredValue({ key: "w", value: "y", secret: true }));
    state = automationReducer(state, automationActions.clearAllStoredValues());
    expect(state).toMatchObject({ storedValues: {}, secretStoredKeys: [] });
  });
});
