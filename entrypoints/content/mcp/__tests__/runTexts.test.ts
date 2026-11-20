import { describe, expect, it } from "vitest";

import { MAX_RUN_TEXTS, MAX_RUN_TEXT_CHARS, REDACTED_TEXT, TRUNCATED_MARK, runTextsForAgent } from "../runTexts";

describe("runTextsForAgent", () => {
  it("returns the texts getText steps stored", () => {
    expect(runTextsForAgent({ panelTitle: "Activity Log", firstEvent: "Venue updated" }, [])).toEqual({
      panelTitle: "Activity Log",
      firstEvent: "Venue updated",
    });
  });

  it("masks values read from a password field, whatever the key is called", () => {
    expect(runTextsForAgent({ login: "hunter2", user: "ann" }, ["login"])).toEqual({ login: REDACTED_TEXT, user: "ann" });
  });

  it("masks keys named like a credential", () => {
    expect(runTextsForAgent({ apiToken: "abc", "card-number": "4111", title: "Home" }, [])).toEqual({
      apiToken: REDACTED_TEXT,
      "card-number": REDACTED_TEXT,
      title: "Home",
    });
  });

  it("cuts a long text and marks the cut", () => {
    const texts = runTextsForAgent({ page: "x".repeat(MAX_RUN_TEXT_CHARS + 10) }, []);
    expect(texts.page).toHaveLength(MAX_RUN_TEXT_CHARS + TRUNCATED_MARK.length);
    expect(texts.page.endsWith(TRUNCATED_MARK)).toBe(true);
  });

  it("keeps at most MAX_RUN_TEXTS keys", () => {
    const many = Object.fromEntries(Array.from({ length: MAX_RUN_TEXTS + 5 }, (_, i) => [`k${i}`, String(i)]));
    expect(Object.keys(runTextsForAgent(many, []))).toHaveLength(MAX_RUN_TEXTS);
  });
});
