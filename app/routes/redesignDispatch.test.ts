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
  /** Further files the rebuilt screen submits from, if it is split across several. */
  screenParts?: string[];
  /**
   * Intents the rebuilt screen deliberately no longer submits, each with the reason.
   *
   * Listing one here is a decision, not a waiver: the action branch stays and stays tested, so
   * the capability is intact and only this screen's route to it has moved.
   */
  droppedIntents?: Record<string, string>;
  /**
   * This route's legacy screen posts through <fetcher.Form>, so its field names are JSX
   * `name` attributes rather than formData calls.
   *
   * Opt-in, because on most screens a JSX `name` is a filter control feeding a GET query
   * string, not an action field.
   */
  jsxNames?: boolean;
  /**
   * This route's action dispatches on its fields, not on an intent.
   *
   * Rewards is the one: its action reads the six values directly. Both renderings must
   * therefore submit NO intent — a rebuilt screen that invented one would post something the
   * action silently ignores, and the field comparison below would not notice.
   */
  intentless?: boolean;
  /**
   * Intents only the rebuilt screen submits, each with the reason.
   *
   * The bar is the same as for a dropped one: the action must handle it and its contract test
   * must cover it. What this does NOT excuse is a new capability — an added intent should be a
   * new route to something the app could already do.
   */
  addedIntents?: Record<string, string>;
  /** Fields only an added intent submits, each with the reason, as for addedIntents. */
  addedFields?: Record<string, string>;
}

/** Every route carrying a flagged rebuild. Stage by stage, this list grows. */
const FLAGGED: FlaggedRoute[] = [
  {
    route: "app/routes/app.questions.tsx",
    screen: "app/components/questions/QuestionsScreen.tsx",
    legacyComponent: "LegacyQuestionsPage",
  },
  {
    route: "app/routes/app.reviews.tsx",
    screen: "app/components/reviews/ReviewsScreen.tsx",
    screenParts: ["app/components/reviews/ReviewDetailPanel.tsx"],
    legacyComponent: "LegacyReviewsPage",
    addedIntents: {
      feature:
        "Featuring was only reachable through the Edit Review form, which is a different " +
        "screen for a one-click decision. The intent calls the same store-scoped updateReview " +
        "that form already uses, so this is a new route to an existing capability.",
      unfeature:
        "The other half of the same toggle — a merchant who can feature a review has to be " +
        "able to stop featuring it from the same place.",
    },
    droppedIntents: {
      "import-csv":
        "Importing moved to Settings → Import reviews, which is the one importer: it offers a " +
        "dry run, an undo and a record of past batches that the modal here never did. The " +
        "action branch and app.reviews.actionContract.test.ts are unchanged.",
    },
  },
  {
    route: "app/routes/app.products.tsx",
    screen: "app/components/products/ProductsScreen.tsx",
    legacyComponent: "LegacyProductsPage",
  },
  {
    route: "app/routes/app.email-studio.tsx",
    screen: "app/components/email/EmailStudioScreen.tsx",
    legacyComponent: "LegacyEmailStudioPage",
  },
  {
    route: "app/routes/app.appearance.tsx",
    screen: "app/components/settings/AppearanceScreen.tsx",
    legacyComponent: "LegacyAppearancePage",
    addedIntents: {
      setPoweredBy:
        "The storefront's \"Powered by Imagyn Reviews\" badge needs an on/off switch. Hiding it " +
        "is Pro (canUseCustomBranding); off on Free returns to the default, which never hides " +
        "the badge on a store installed since it existed.",
    },
    addedFields: { show: "setPoweredBy's on/off value; no other intent reads it." },
  },
  {
    route: "app/routes/app.widgets_.carousel.tsx",
    screen: "app/components/carousel/CarouselScreen.tsx",
    legacyComponent: "LegacyCarouselCustomizePage",
    intentless: true,
  },
  {
    route: "app/routes/app.settings.seo.tsx",
    screen: "app/components/settings/SeoScreen.tsx",
    legacyComponent: "LegacySettingsSeoPage",
  },
  {
    route: "app/routes/app.settings.coupons.tsx",
    screen: "app/components/settings/CouponsScreen.tsx",
    legacyComponent: "LegacySettingsCouponsPage",
    addedIntents: {
      deleteDraft:
        "A campaign that never reached Shopify could only be ended, so a test or mistaken draft " +
        "stayed listed forever. deleteDraftCoupon refuses anything with a Shopify discount or a " +
        "redemption, so nothing that exists outside this app can be orphaned.",
    },
  },
  {
    route: "app/routes/app.settings.referrals.tsx",
    screen: "app/components/settings/ReferralsScreen.tsx",
    legacyComponent: "LegacySettingsReferralsPage",
  },
  {
    route: "app/routes/app.settings.productGroups.tsx",
    screen: "app/components/settings/ProductGroupsScreen.tsx",
    legacyComponent: "LegacyProductGroupsPage",
    jsxNames: true,
  },
  {
    route: "app/routes/app.settings.rewards.tsx",
    screen: "app/components/settings/RewardsScreen.tsx",
    legacyComponent: "LegacySettingsRewardsPage",
    intentless: true,
  },
  {
    route: "app/routes/app.settings.trust.tsx",
    screen: "app/components/settings/TrustScreen.tsx",
    legacyComponent: "LegacySettingsTrustPage",
  },
  {
    route: "app/routes/app.settings.requests.tsx",
    screen: "app/components/settings/RequestSchedulingScreen.tsx",
    legacyComponent: "LegacySettingsRequestsPage",
  },
  {
    route: "app/routes/app.settings.moderation.tsx",
    screen: "app/components/settings/ModerationScreen.tsx",
    legacyComponent: "LegacySettingsModerationPage",
  },
  {
    route: "app/routes/app.settings.import.tsx",
    screen: "app/components/settings/ImportScreen.tsx",
    legacyComponent: "LegacyImportReviewsPage",
  },
  {
    route: "app/routes/app.requests.tsx",
    screen: "app/components/requests/RequestsScreen.tsx",
    screenParts: [
      "app/components/requests/RequestDetailPanel.tsx",
      "app/components/requests/SendRequestModal.tsx",
    ],
    legacyComponent: "LegacyRequestsPage",
  },
];

/**
 * Every intent value submitted from a source file.
 *
 * Reads the whole property value after `_intent:` rather than only a bare string literal,
 * because both screens pick some intents with a ternary — `_intent: review.archivedAt ?
 * "unarchive" : "archive"`. An extractor that only matched `_intent: "x"` saw neither side's
 * archive intents at all, so the comparison silently skipped them and looked green.
 */
function submittedIntents(source: string): Set<string> {
  const intents = new Set<string>();

  for (const [, value] of source.matchAll(/_intent:\s*([^,\n}]+)/g)) {
    const literals = [...value.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

    if (literals.length > 0) {
      for (const literal of literals) intents.add(literal);
      continue;
    }

    // `_intent: nextIntent` — one level of indirection, which is how the screen that shipped
    // picks between replyCreate and replyUpdate. Resolved rather than ignored, because
    // ignoring it meant two of the sixteen intents were never compared.
    const identifier = value.trim().match(/^[A-Za-z_]\w*$/)?.[0];
    if (!identifier) continue;

    const declaration = source.match(new RegExp(`\\b(?:const|let|var)\\s+${identifier}\\s*=\\s*([^;\n]+)`));
    const initialiser = declaration?.[1] ?? "";

    // Only a ternary between literals. Anything else is a value computed at runtime — the
    // action's own `const intent = String(formData.get("_intent"))` is the trap here, and
    // reading its literals would add "_intent" to the set as though it were an intent.
    if (!/\?[^:]*:/.test(initialiser)) continue;
    for (const [, literal] of initialiser.matchAll(/"([^"]+)"/g)) intents.add(literal);
  }

  // `_intent: confirmPrompt.intent` — a property whose type is a union of string literals,
  // which is how both Requests screens submit cancel and delete. Resolved by finding that
  // property's declared type, because the alternative was not comparing those two intents at
  // all: the destructive pair, on both screens, excluded from the only guard that checks they
  // still line up. The type is the authority here, not a guess — if it ever stops being a
  // union of literals, nothing is added and the comparison fails loudly rather than quietly.
  for (const [, property] of source.matchAll(/_intent:\s*\w+\.(\w+)\b/g)) {
    const declaration = source.match(new RegExp(`\\b${property}:\\s*((?:"[^"]+"\\s*\\|\\s*)+"[^"]+")`));
    if (!declaration) continue;
    for (const [, literal] of declaration[1].matchAll(/"([^"]+)"/g)) intents.add(literal);
  }
  // formData.append("_intent", "x") and formData.set("_intent", "x").
  //
  // The bare `intent` spelling is matched too: Trust's action reads formData.get("intent"),
  // not "_intent". That split is real and deliberate across this codebase — the Dashboard's
  // recheck posts the same way — so the extractor follows it rather than the screens being
  // tidied to one spelling, which would change what the server receives.
  for (const [, value] of source.matchAll(/\b_?intent",\s*"([^"]+)"/g)) intents.add(value);

  // <input type="hidden" name="intent" value="create" />
  //
  // Product groups' legacy screen posts through five <fetcher.Form>s rather than
  // fetcher.submit, so its intents live in JSX attributes. Without this the comparison for
  // that route saw none of them.
  for (const [, value] of source.matchAll(/name="_?intent"\s+value="([^"]+)"/g)) intents.add(value);

  return intents;
}

/**
 * The form field names a source submits alongside an intent.
 *
 * Handles shorthand properties as well as `key: value`. The legacy Reviews screen submits
 * `{ _intent: "draftReply", reviewId, existingDraft, replyTone }`, and an extractor that only
 * understood the colon form reported three of its fields as new inventions of the rebuild.
 */
function submittedFields(source: string, { jsxNames = false } = {}): Set<string> {
  const fields = new Set<string>();

  // `name="groupId"` on a control inside a <fetcher.Form>.
  //
  // Opt-in per route, because for most screens a JSX `name` is not an action field at all:
  // the rebuilt Reviews and Questions screens name their filter controls so the browser can
  // build a GET query string, and sweeping those in would compare URL parameters against form
  // fields. Product groups is the route that needs it — its legacy screen posts through five
  // <fetcher.Form>s, so every field it submits is a JSX attribute.
  if (jsxNames) {
    for (const [, name] of source.matchAll(/\bname="(\w+)"/g)) fields.add(name);
  }

  // Any call whose name contains "submit", rather than the two exact names the Reviews
  // screens happen to use. Both Requests screens call their helper `submitAction`, and the
  // rebuilt one reaches it through an `onSubmit` prop from two child components — so a regex
  // insisting on `submit` or `submitMutation` saw three of its ten fields and left the
  // comparison all but vacuous.
  for (const [, body] of source.matchAll(/\w*[Ss]ubmit\w*\(\{([^}]*)\}/g)) {
    for (const entry of body.split(",")) {
      const key = entry.trim().split(":")[0].trim();
      if (/^[A-Za-z_]\w*$/.test(key)) fields.add(key);
    }
  }

  // `formData.append("fieldName", value)` and `formData.set("fieldName", value)`.
  //
  // The settings screens build their payload field by field this way rather than from an
  // object literal, so without this the extractor found nothing on either side of those
  // routes and the comparison asserted nothing at all. It also strengthens Requests, whose
  // bulk ids are appended one at a time precisely because the action reads them with getAll.
  for (const [, name] of source.matchAll(/\.(?:append|set)\(\s*"([^"]+)"/g)) fields.add(name);

  return fields;
}

/**
 * Flagged routes whose action contract there is nothing to compare, because they have none.
 *
 * Four of the rebuilt screens are read-only. The intent/field comparison below is meaningless
 * for them, but the rest of the dispatch contract is not: the choice must still come from the
 * shared flag, the legacy component must still exist and still be what an unflagged store
 * gets, and the loader must stay on the route rather than being duplicated into the screen.
 * Without this list those four routes would have no guard at all.
 */
const FLAGGED_READ_ONLY: Array<{ route: string; screen: string; legacyComponent: string }> = [
  {
    route: "app/routes/app._index.tsx",
    screen: "app/components/dashboard/DashboardScreen.tsx",
    legacyComponent: "LegacyIndex",
  },
  {
    route: "app/routes/app.analytics.tsx",
    screen: "app/components/analytics/AnalyticsScreen.tsx",
    legacyComponent: "LegacyAnalyticsPage",
  },
  {
    route: "app/routes/app.widgets.tsx",
    screen: "app/components/widgets/WidgetsScreen.tsx",
    legacyComponent: "LegacyWidgetsPage",
  },
  {
    route: "app/routes/app.settings._index.tsx",
    screen: "app/components/settings/SettingsIndexScreen.tsx",
    legacyComponent: "LegacySettingsOverviewPage",
  },
];

describe.each(FLAGGED_READ_ONLY)("$route (read-only)", ({ route, screen, legacyComponent }) => {
  const routeSource = readFileSync(route, "utf8");
  const screenSource = readFileSync(screen, "utf8");

  it("both files exist", () => {
    expect(existsSync(route)).toBe(true);
    expect(existsSync(screen)).toBe(true);
  });

  it("chooses between the two on the shared flag, never on anything local", () => {
    expect(routeSource).toContain("useRedesignEnabled()");
    expect(routeSource).not.toContain("isRedesignEnabledForShop");
    // A second source of truth is how the navigation and the screen come to disagree.
    expect(screenSource).not.toContain("useRedesignEnabled");
  });

  it("still renders the screen that shipped when the flag is off", () => {
    expect(routeSource).toContain(`function ${legacyComponent}(`);
    expect(routeSource).toMatch(new RegExp(`:\\s*<${legacyComponent}\\s*/>`));
  });

  it("keeps the loader on the route, shared by both renderings", () => {
    expect(routeSource).toMatch(/export const loader\s*[=:]/);
    expect(screenSource).not.toMatch(/export const (loader|action)\s*[=:]/);
  });

  // The flag's value has to drive the ternary. Calling the hook inside one branch is a
  // rules-of-hooks violation, so every one of these assigns it to a const first.
  it("drives the choice from the flag's value", () => {
    const binding = routeSource.match(/const\s+(\w+)\s*=\s*useRedesignEnabled\(\)/)?.[1];
    expect(binding, "useRedesignEnabled() result is not bound to a const").toBeTruthy();
    expect(new RegExp(`\\b${binding}\\s*\\?`).test(routeSource)).toBe(true);
  });
});

describe("flagged routes have something to check", () => {
  it("lists at least one, so this cannot go vacuous", () => {
    expect(FLAGGED.length).toBeGreaterThan(0);
  });

  it.each(FLAGGED)("$route and $screen both exist", ({ route, screen }) => {
    expect(existsSync(route), `${route} is missing`).toBe(true);
    expect(existsSync(screen), `${screen} is missing`).toBe(true);
  });
});

describe.each(FLAGGED)(
  "$route",
  ({ route, screen, screenParts = [], legacyComponent, droppedIntents = {}, addedIntents = {}, addedFields = {}, intentless = false, jsxNames = false }) => {
  const routeSource = readFileSync(route, "utf8");
  const screenSource = [screen, ...screenParts].map((path) => readFileSync(path, "utf8")).join("\n");

  it("chooses between the two on the shared flag, never on anything local", () => {
    expect(routeSource).toContain("useRedesignEnabled()");

    // The flag's value has to be what the ternary branches on — either called inline, or
    // assigned to a const first and that const used. The second form is not optional on every
    // route: calling a hook inside one branch of the ternary is a rules-of-hooks violation,
    // and this test used to insist on exactly the shape eslint rejects.
    const inline = /useRedesignEnabled\(\)\s*\?/.test(routeSource);
    const viaConst = (() => {
      const binding = routeSource.match(/const\s+(\w+)\s*=\s*useRedesignEnabled\(\)/)?.[1];
      return binding ? new RegExp(`\\b${binding}\\s*\\?`).test(routeSource) : false;
    })();
    expect(inline || viaConst, "the flag's value does not drive the choice of screen").toBe(true);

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

  it("submits the same intents from both renderings, bar the ones deliberately changed", () => {
    const legacy = submittedIntents(routeSource);
    const rebuilt = submittedIntents(screenSource);
    const expected = [...legacy, ...Object.keys(addedIntents)].filter((intent) => !(intent in droppedIntents));

    if (intentless) {
      expect(legacy.size, "this route was marked intentless but the legacy screen posts one").toBe(0);
      expect(rebuilt.size, "the rebuilt screen posts an intent this action does not read").toBe(0);
      return;
    }

    expect(legacy.size, "the legacy screen submits no intents — has it moved?").toBeGreaterThan(0);
    expect([...rebuilt].sort()).toEqual([...new Set(expected)].sort());
  });

  it.each(Object.entries(addedIntents))("adds %s on purpose, and says why", (intent, reason) => {
    expect(submittedIntents(screenSource)).toContain(intent);
    expect(reason.length).toBeGreaterThan(40);
  });

  // An added intent is only acceptable as a new route to something the server already does.
  // The action has to handle it, and its contract test has to cover it, exactly as for one
  // that was dropped.
  it.each(Object.keys(addedIntents))("handles %s on the server, with a contract test", (intent) => {
    expect(routeSource).toContain(`intent === "${intent}"`);

    const contractTest = route.replace(/\.tsx$/, ".actionContract.test.ts");
    expect(existsSync(contractTest), `${contractTest} is missing`).toBe(true);
    expect(readFileSync(contractTest, "utf8")).toContain(intent);
  });

  it.each(Object.entries(droppedIntents))("drops %s on purpose, and says why", (intent, reason) => {
    expect(submittedIntents(routeSource), `${intent} was never submitted by the legacy screen`).toContain(intent);
    expect(submittedIntents(screenSource)).not.toContain(intent);
    // The reason is the point: a dropped intent without one is an accident with a test around it.
    expect(reason.length).toBeGreaterThan(40);
  });

  // The capability does not go away just because this screen stopped using it. A dropped
  // intent must still be handled by the action and still be covered by its contract test.
  it.each(Object.keys(droppedIntents))("keeps handling %s on the server", (intent) => {
    expect(routeSource).toContain(`intent === "${intent}"`);

    const contractTest = route.replace(/\.tsx$/, ".actionContract.test.ts");
    expect(existsSync(contractTest), `${contractTest} is missing`).toBe(true);
    expect(readFileSync(contractTest, "utf8")).toContain(intent);
  });

  it("submits the same field names from both renderings", () => {
    const legacy = submittedFields(routeSource, { jsxNames });
    const rebuilt = submittedFields(screenSource, { jsxNames });

    expect(legacy.size).toBeGreaterThan(0);
    for (const field of rebuilt) {
      if (field in addedFields) continue;
      expect(legacy, `the rebuilt screen submits "${field}", which the legacy screen never did`).toContain(field);
    }
  });
  },
);
