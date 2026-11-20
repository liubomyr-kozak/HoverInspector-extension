import { describe, expect, it } from "vitest";

import { parseHideGifLogo } from "../hideLogo";

describe("parseHideGifLogo", () => {
  it("hides the logo only for a stored true", () => {
    expect(parseHideGifLogo(true)).toBe(true);
  });

  it.each([undefined, null, false, "true", 1, 0, {}, []])("keeps the logo shown for %j", (value) => {
    expect(parseHideGifLogo(value)).toBe(false);
  });
});
