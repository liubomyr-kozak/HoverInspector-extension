import { describe, expect, it } from "vitest";
import { isSameDocumentNavigation } from "../navigationUtils";

describe("isSameDocumentNavigation", () => {
  const current = "https://app.example.com/admin?tab=1#/home";

  it("is true when only the fragment changes (no load event will come)", () => {
    expect(isSameDocumentNavigation("https://app.example.com/admin?tab=1#/venues", current)).toBe(true);
    expect(isSameDocumentNavigation("#/venues", current)).toBe(true);
  });

  it("is true from a URL without a fragment", () => {
    expect(isSameDocumentNavigation("https://app.example.com/admin#/venues", "https://app.example.com/admin")).toBe(true);
  });

  it("is false for another path, query or origin", () => {
    expect(isSameDocumentNavigation("https://app.example.com/other#/venues", current)).toBe(false);
    expect(isSameDocumentNavigation("https://app.example.com/admin?tab=2#/home", current)).toBe(false);
    expect(isSameDocumentNavigation("https://other.example.com/admin?tab=1#/home", current)).toBe(false);
  });

  it("is false when the target has no fragment (leaving the fragment reloads the page)", () => {
    expect(isSameDocumentNavigation("https://app.example.com/admin?tab=1", current)).toBe(false);
  });

  it("is false for an invalid URL", () => {
    expect(isSameDocumentNavigation("http://", current)).toBe(false);
  });
});
