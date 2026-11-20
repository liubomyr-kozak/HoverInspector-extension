import { describe, expect, it } from "vitest";
import { getGifFilename, slugify } from "../filename";

describe("slugify", () => {
  it("makes lowercase dash-separated ASCII", () => {
    expect(slugify("  Checkout: Pay & Go!  ")).toBe("checkout-pay-go");
    expect(slugify("Café déjà vu")).toBe("cafe-deja-vu");
  });

  it("is empty when no letters or digits remain", () => {
    expect(slugify("Привіт ✓")).toBe("");
  });

  it("limits the length without a trailing dash", () => {
    const slug = slugify("word ".repeat(20));
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("getGifFilename", () => {
  const date = new Date(2026, 10, 5, 9, 7);

  it("names the file after the scenario and the local date and time", () => {
    expect(getGifFilename("Login flow", date)).toBe("login-flow-2026-11-05-0907.gif");
  });

  it("falls back to clicks", () => {
    expect(getGifFilename("", date)).toBe("clicks-2026-11-05-0907.gif");
    expect(getGifFilename("***", date)).toBe("clicks-2026-11-05-0907.gif");
  });
});
