// A route with two renderings must send one set of requests.
//
// While the redesign runs, some routes render either a rebuilt screen or the one that shipped,
// chosen per store. The loader and action are shared, so the server cannot tell which screen a
// request came from — which means a rebuilt screen that posts `questionId` as `id`, or invents
// an intent the action does not handle, fails only for the stores the flag is on for, and
// looks like a backend bug.
//
// These read the two sources and compare what they submit. That is a coarse check, but it is
// the one that catches the divergence early; the per-route *.actionContract tests already pin
// what the server accepts, and the browser suite drives the rebuilt screen for real.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface FlaggedRoute {
  /** The route that chooses between the two. */
  route: string;
  /** The rebuilt screen it renders when the flag is on. */
  screen: string;
  /** The component rendered when the flag is off, defined in the route file. */
  legacyComponent: string;
}

/** Every route carrying a flagged rebuild. Stage by stage, this list grows. */
const FLAGGED: FlaggedRoute[] = [
  {
    route: "app/routes/app.questions.tsx",
    screen: "app/components/questions/QuestionsScreen.tsx",
    legacyComponent: "LegacyQuestionsPage",
  },
];

/** Every `_intent: "x"` and `_intent", "x"` value submitted from a source file. */
function submittedIntents(source: string): Set<string> {
  const intents = new Set<string>();
  for (const [, value] of source.matchAll(/_intent:\s*"([^"]+)"/g)) intents.add(value);
  for (const [, value] of source.matchAll(/_intent",\s*"([^"]+)"/g)) intents.add(value);
  return intents;
}

/** The form field names a source submits alongside an intent. */
function submittedFields(source: string): Set<string> {
  const fields = new Set<string>();
  for (const [, body] of source.matchAll(/submit(?:Mutation)?\(\{([^}]*)\}/g)) {
    for (const [, key] of body.matchAll(/(\w+)\s*:/g)) fields.add(key);
  }
  return fields;
}

describe("flagged routes have something to check", () => {
  it("lists at least one, so this cannot go vacuous", () => {
    expect(FLAGGED.length).toBeGreaterThan(0);
  });

  it.each(FLAGGED)("$route and $screen both exist", ({ route, screen }) => {
    expect(existsSync(route), `${route} is missing`).toBe(true);
    expect(existsSync(screen), `${screen} is missing`).toBe(true);
  });
});

describe.each(FLAGGED)("$route", ({ route, screen, legacyComponent }) => {
  const routeSource = readFileSync(route, "utf8");
  const screenSource = readFileSync(screen, "utf8");

  it("chooses between the two on the shared flag, never on anything local", () => {
    expect(routeSource).toContain("useRedesignEnabled");
    expect(routeSource).toMatch(/useRedesignEnabled\(\)\s*\?/);
    // A second source of truth is how the navigation and the screen come to disagree.
    expect(routeSource).not.toContain("isRedesignEnabledForShop");
    expect(screenSource).not.toContain("useRedesignEnabled");
  });

  it("still renders the screen that shipped when the flag is off", () => {
    expect(routeSource).toContain(`function ${legacyComponent}(`);
    expect(routeSource).toMatch(new RegExp(`:\\s*<${legacyComponent}\\s*/>`));
  });

  it("keeps the loader and action on the route, shared by both renderings", () => {
    expect(routeSource).toMatch(/export const loader\s*[=:]/);
    expect(routeSource).toMatch(/export const action\s*[=:]/);
    expect(screenSource).not.toMatch(/export const (loader|action)\s*[=:]/);
  });

  it("submits the same intents from both renderings", () => {
    const legacy = submittedIntents(routeSource);
    const rebuilt = submittedIntents(screenSource);

    expect(legacy.size, "the legacy screen submits no intents — has it moved?").toBeGreaterThan(0);
    expect([...rebuilt].sort()).toEqual([...legacy].sort());
  });

  it("submits the same field names from both renderings", () => {
    const legacy = submittedFields(routeSource);
    const rebuilt = submittedFields(screenSource);

    expect(legacy.size).toBeGreaterThan(0);
    expect([...rebuilt].sort()).toEqual([...legacy].sort());
  });
});
