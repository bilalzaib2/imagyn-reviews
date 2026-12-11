import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Google, SEO & AI.
const SEO = "/?screen=settings-seo-next";
const FREE = "/?screen=settings-seo-next-free";
const FEED_OFF = "/?screen=settings-seo-next-feed-off";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(SEO);

  await expect(page.locator("s-page")).toHaveText(/Google, SEO & AI/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=settings-seo");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test("says structured data needs no setup, and how to turn it off", async ({ page }) => {
  await page.goto(SEO);

  await expect(page.getByText("Already on")).toBeVisible();
  await expect(page.getByText(/There is nothing to set up/)).toBeVisible();
  await expect(page.getByText(/Include reviews in search engine markup/)).toBeVisible();
});

// They were two cards governed by one switch, and the second card's only content was "turn on
// the review feed above".
test.describe("the feeds are one feature, so they are one section", () => {
  test("one switch, and both URLs under it", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByRole("checkbox", { name: /Publish a review feed/ })).toBeChecked();
    await expect(page.getByText("Google Merchant Center feed")).toBeVisible();
    await expect(page.getByText("Plain JSON, for anything else")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open it" })).toHaveCount(2);
  });

  test("with the feed off, neither URL is shown", async ({ page }) => {
    await page.goto(FEED_OFF);

    await expect(page.getByRole("checkbox", { name: /Publish a review feed/ })).not.toBeChecked();
    await expect(page.getByText("Google Merchant Center feed")).toHaveCount(0);
    await expect(page.getByText(/turn on the review feed above/i)).toHaveCount(0);
  });

  test("reports how much of the store is in the feed", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByText("58 of 64 reviews are in the feed")).toBeVisible();
    await expect(page.getByRole("progressbar", { name: /included in the feed/ })).toHaveAttribute(
      "aria-valuenow",
      "91",
    );
  });

  // Which reason it is decides what the merchant does next, so the count alone is not enough.
  test("says why each excluded review was left out", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByText(/4 with no storefront product to link to, 2 with nothing written/)).toBeVisible();
  });

  test("is honest that Merchant Center is the merchant's own account to set up", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByText(/this app\s+does not create or manage one for you/)).toBeVisible();
  });
});

test.describe("public surfaces", () => {
  test("shows the public review page URL and a way to open it", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByText("https://app.imagyn.co/reviews-site/verve-outdoor")).toBeVisible();
    await expect(page.getByRole("link", { name: "View it" })).toBeVisible();
  });

  // No traffic, sales or ranking claim is attached to the network switch, because none has
  // been measured.
  test("the network switch says what it does and claims nothing more", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByRole("checkbox", { name: /public Imagyn Reviews network/ })).not.toBeChecked();
    await expect(page.getByText(/Your store is not shown on the network/)).toBeVisible();
    await expect(page.getByText(/more traffic|boost|increase sales/i)).toHaveCount(0);
  });
});

test.describe("AI", () => {
  test("separates the per-product summary from the store-wide one", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByRole("heading", { name: "A summary per product" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "One summary for the whole store" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Draft replies" })).toBeVisible();
  });

  test("shows the generated store summary as a quotation, with what it was built from", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByText(/Shoppers highlight build quality/)).toBeVisible();
    await expect(page.getByText(/From 64 approved reviews/)).toBeVisible();
  });

  test("the display switches reflect what is stored", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByRole("checkbox", { name: /Product Reviews widget/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Reviews Summary widget/ })).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: /public review page/ })).not.toBeChecked();
  });

  test("a Free store is told what needs Pro, and the AI controls are unavailable", async ({ page }) => {
    await page.goto(FREE);

    await expect(page.getByText("AI features need Pro")).toBeVisible();
    await expect(page.getByText(/Everything above works on every plan/)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Product Reviews widget/ })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Write it/ })).toBeDisabled();
  });

  // Theme-editor-only blocks have no switch here, and the screen says so rather than leaving a
  // merchant hunting.
  test("says which blocks are controlled in the theme editor instead", async ({ page }) => {
    await page.goto(SEO);

    await expect(page.getByText(/standalone Product AI Summary block has no switch here/)).toBeVisible();
    await expect(page.getByText(/standalone Store AI Summary block has no switch here either/)).toBeVisible();
  });
});

// It was honest — it said plainly that nothing was available — but a roadmap note is not a
// setting, and no capability went with it.
test("carries no roadmap paragraph", async ({ page }) => {
  await page.goto(SEO);

  await expect(page.getByText("Coming next")).toHaveCount(0);
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SEO);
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
  await page.goto(SEO);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
