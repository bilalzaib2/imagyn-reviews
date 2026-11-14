// The flag has an asymmetric blast radius.
//
// Resolving it to false when it should be true shows a merchant the screen they already had —
// a non-event. Resolving it to true when it should be false puts a merchant on a rebuilt
// screen nobody signed off for them, mid-task, with no warning. So every path that is not an
// explicit, well-formed "on" has to come out false, and these pin that.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { APP_SHELL_ROUTE_ID, redesignFromShellData } from "./useRedesignEnabled";

describe("the redesign flag is on only when the shell says so", () => {
  it("is on for the shell's own well-formed data", () => {
    expect(redesignFromShellData({ apiKey: "k", storeName: "Verve", redesign: true })).toBe(true);
  });

  it("is off when the shell says so", () => {
    expect(redesignFromShellData({ redesign: false })).toBe(false);
  });
});

describe("every other outcome falls back to the legacy screen", () => {
  it.each([
    ["no shell data at all — the route id changed, or the screen is mounted outside the shell", undefined],
    ["null", null],
    ["shell data without the field — an older deploy's loader", {}],
    ["the field present but not set", { redesign: undefined }],
  ])("%s", (_case, data) => {
    expect(redesignFromShellData(data)).toBe(false);
  });

  // Loader data crosses a serialization boundary. A field that arrives as the STRING "false"
  // is truthy, and a truthiness check here would turn the redesign on for every store.
  it.each([
    ["the string \"true\"", { redesign: "true" }],
    ["the string \"false\"", { redesign: "false" }],
    ["the number 1", { redesign: 1 }],
    ["an object", { redesign: {} }],
    ["an array", { redesign: [] }],
  ])("%s is not a boolean true, so it is off", (_case, data) => {
    expect(redesignFromShellData(data)).toBe(false);
  });
});

describe("the route id the hook reads from", () => {
  // The hook asks React Router for one route's data by id. If flat-routes ever generates a
  // different id for the shell, the lookup returns undefined and every store quietly falls
  // back to legacy — safe, but silent. This at least pins the file that id refers to.
  it("names a route file that exists", () => {
    expect(APP_SHELL_ROUTE_ID).toBe("routes/app");
    expect(() => readFileSync("app/routes/app.tsx", "utf8")).not.toThrow();
  });

  it("points at the route that actually resolves the flag", () => {
    const shell = readFileSync("app/routes/app.tsx", "utf8");

    expect(shell).toContain("isRedesignEnabledForShop");
    expect(shell).toMatch(/redesign:\s*isRedesignEnabledForShop\(session\.shop\)/);
  });
});
