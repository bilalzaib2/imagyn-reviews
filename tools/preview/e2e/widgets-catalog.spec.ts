import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of the Widgets catalog. The thing it must not do is claim a widget is
// on a storefront when the app has not established that, so most of these are about the
// difference between "looked and did not find it" and "cannot look at all".
const WIDGETS = "/?screen=widgets-next";
const FRESH = "/?screen=widgets-next-fresh";
const FREE = "/?screen=widgets-next-free";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(WIDGETS);

  await expect(page.locator("s-page")).toHaveText(/Widgets/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the catalog that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=widgets");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test("offers every one of the ten real blocks", async ({ page }) => {
  await page.goto(WIDGETS);

  // Ten, because that is how many the theme extension actually ships. A catalog that invents
  // an eleventh is offering something a merchant cannot add.
  await expect(page.getByRole("listitem")).toHaveCount(10);

  for (const title of [
    "Product Reviews Widget",
    "Product Rating Badge",
    "Collection Rating Badge",
    "Review Carousel",
    "Video Reviews Carousel",
    "Reviews Summary",
    "Floating Reviews",
    "Product AI Summary",
    "Store AI Summary",
    "Trust Badge",
  ]) {
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
});

test("every card carries its own original artwork", async ({ page }) => {
  await page.goto(WIDGETS);

  // One inline SVG per card, drawn by the app — not a screenshot, not a shared placeholder.
  const svgCounts = await page.getByRole("listitem").evaluateAll((cards) =>
    cards.map((card) => card.querySelectorAll("svg").length),
  );

  expect(svgCounts).toHaveLength(10);
  expect(svgCounts.every((count) => count > 0), `cards without artwork: ${svgCounts.filter((c) => c === 0).length}`).toBe(true);
});

test.describe("install status is never asserted without evidence", () => {
  test("says what it found when it could look", async ({ page }) => {
    await page.goto(WIDGETS);

    const card = page.getByRole("listitem").filter({ hasText: "Product Reviews Widget" });
    await expect(card.getByText("On your storefront")).toBeVisible();
  });

  test("gives the reason when it could not reach a yes or no", async ({ page }) => {
    await page.goto(WIDGETS);

    const card = page.getByRole("listitem").filter({ hasText: "Product Rating Badge" });
    await expect(card.getByText("Not confirmed")).toBeVisible();
    await expect(card.getByText(/password protected/)).toBeVisible();
  });

  // Different from having looked and not found it. Floating Reviews and Trust Badge have no
  // detection marker at all, so "Not added yet" there would be a claim the app cannot support.
  test("says plainly when a block cannot be detected at all", async ({ page }) => {
    await page.goto(WIDGETS);

    for (const title of ["Floating Reviews", "Trust Badge"]) {
      const card = page.getByRole("listitem").filter({ hasText: title });
      await expect(card.getByText("This one can't be detected automatically.")).toBeVisible();
      await expect(card.getByText("Not added yet")).toHaveCount(0);
    }
  });

  test("counts only what it actually detected", async ({ page }) => {
    await page.goto(WIDGETS);
    await expect(page.getByText("1 of 10 detected on your storefront.")).toBeVisible();

    await page.goto(FRESH);
    await expect(page.getByText("None detected on your storefront yet.")).toBeVisible();
  });
});

test.describe("every action goes somewhere real", () => {
  // Each Customize goes to that widget's own editor (inAppEditorHref in widgetCatalog.shared.ts).
  // Driving this off the card's `status: "editable"` field instead once put a Customize button on
  // Product Reviews whose only destination was the carousel's settings screen.
  test("Customize appears on the blocks with an in-app editor, each to its own editor", async ({ page }) => {
    await page.goto(WIDGETS);

    // By the card's own title: a description may name another widget ("Store AI Summary").
    const card = (title: string) =>
      page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
    for (const [title, href] of [
      ["Review Carousel", /\/app\/widgets\/carousel/],
      ["Trust Badge", /\/app\/widgets\/storefront\?widget=trustBadge/],
      ["Product Rating Badge", /\/app\/widgets\/storefront\?widget=ratingBadge/],
      ["Collection Rating Badge", /\/app\/widgets\/storefront\?widget=collectionBadge/],
      ["Reviews Summary", /\/app\/widgets\/storefront\?widget=storeReviews/],
      ["Floating Reviews", /\/app\/widgets\/storefront\?widget=floatingReviews/],
      ["Video Reviews Carousel", /\/app\/widgets\/storefront\?widget=videoCarousel/],
      ["Product AI Summary", /\/app\/widgets\/storefront\?widget=productAiSummary/],
      ["Store AI Summary", /\/app\/widgets\/storefront\?widget=storeAiSummary/],
      // Its own editor since version 118 (app.widgets_.product-reviews.tsx), so all ten have one.
      ["Product Reviews Widget", /\/app\/widgets\/product-reviews/],
    ] as const) {
      await expect(card(title).getByRole("link", { name: "Customize" }), title).toHaveAttribute("href", href);
    }
  });

  // An App Bridge admin link opened by the admin itself. The old route link was fetched by React
  // Router as client-side data and rendered "401 Unauthorized" inside the admin (production,
  // 2026-12-11).
  test("Add to theme is an App Bridge deep link into the theme editor", async ({ page }) => {
    await page.goto(WIDGETS);

    const card = page.getByRole("listitem").filter({ hasText: "Product Reviews Widget" });
    const link = card.getByRole("link", { name: "Add to theme" });
    await expect(link).toHaveAttribute(
      "href",
      /^shopify:\/\/admin\/themes\/current\/editor\?template=product&addAppBlockId=[^&]+%2Fstar_rating&target=newAppsSection$/,
    );
    await expect(link).toHaveAttribute("target", "_top");
  });

  test("a Pro block on a Free plan offers the upgrade instead of a dead control", async ({ page }) => {
    await page.goto(FREE);

    const card = page.getByRole("listitem").filter({ hasText: "Video Reviews Carousel" });
    await expect(card.getByText("Pro", { exact: true })).toBeVisible();
    await expect(card.getByRole("link", { name: "Upgrade to use" })).toHaveAttribute("href", /\/app\/billing/);
  });

  test("and that same block is usable on Pro", async ({ page }) => {
    await page.goto(WIDGETS);

    const card = page.getByRole("listitem").filter({ hasText: "Video Reviews Carousel" });
    await expect(card.getByRole("link", { name: "Upgrade to use" })).toHaveCount(0);
    await expect(card.getByRole("link", { name: "Add to theme" })).toBeVisible();
  });
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(WIDGETS);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }
});

test("has no serious or critical accessibility violations", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(WIDGETS);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
