import { describe, expect, it } from "vitest";

import { originPatterns, releasedOrigins } from "../origins";

describe("releasedOrigins", () => {
  it("lists the origins no tab holds any more", () => {
    expect(releasedOrigins(["https://a.test", "https://b.test", "https://a.test"], ["https://b.test"])).toEqual(["https://a.test"]);
  });

  it("keeps an origin another tab still holds", () => {
    expect(releasedOrigins(["https://a.test", "https://a.test"], ["https://a.test"])).toEqual([]);
  });

  it("lets go of everything when all tabs are released", () => {
    expect(releasedOrigins(["https://a.test", "http://b.test:8080"], [])).toEqual(["https://a.test", "http://b.test:8080"]);
  });
});

describe("originPatterns", () => {
  it("matches every page of each origin", () => {
    expect(originPatterns(["https://a.test", "http://b.test:8080"])).toEqual(["https://a.test/*", "http://b.test:8080/*"]);
  });
});
