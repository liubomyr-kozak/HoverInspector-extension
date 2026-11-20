import { describe, expect, it } from "vitest";
import { isAncestorRoute, isParentRoute, routeLabel, routeOf } from "../routes";

describe("routeOf", () => {
  it("drops the origin, the query and record ids", () => {
    expect(routeOf("https://a.io/administration/organization/01a0392f-da34-77fb-aac5-9943cd45067f/venue/42?mode=create")).toBe(
      "/administration/organization/:id/venue/:id",
    );
    expect(routeOf("https://a.io/users/x7k2p9q4m1z8w3/edit")).toBe("/users/:id/edit");
  });

  it("keeps page names, also with a digit or two", () => {
    expect(routeOf("https://a.io/v2/settings/billing")).toBe("/v2/settings/billing");
    expect(routeOf("https://a.io/")).toBe("/");
    expect(routeOf(undefined)).toBe("/");
  });
});

describe("route helpers", () => {
  it("labels a page by its last segment that is not a record", () => {
    expect(routeLabel("/a/:id/configurations")).toBe("configurations");
    expect(routeLabel("/a/:id")).toBe("a");
    expect(routeLabel("/")).toBe("Home");
  });

  it("tells ancestors and the page right above", () => {
    expect(isAncestorRoute("/a/:id", "/a/:id/b/c")).toBe(true);
    expect(isAncestorRoute("/a", "/ab/c")).toBe(false);
    expect(isAncestorRoute("/a", "/a")).toBe(false);
    expect(isAncestorRoute("/", "/a")).toBe(true);
    expect(isParentRoute("/a", "/a/b")).toBe(true);
    expect(isParentRoute("/a", "/a/b/c")).toBe(false);
  });
});
