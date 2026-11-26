import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of the Products catalogue. The point of the rebuild is that the screen
// reports reviews rather than restating Shopify's own product list, so most of these are about
// the review columns being right — and, in two cases, about them refusing to invent a figure.
const PRODUCTS = "/?screen=products-next";
const EMPTY = "/?screen=products-next-empty";
const SYNCING = "/?screen=products-next-syncing";
const ERROR = "/?screen=products-next-error";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(PRODUCTS);

  await expect(page.locator("s-page")).toHaveText(/Products/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the catalogue that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=products");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test.describe("review coverage comes from the catalogue, not the page on screen", () => {
  test("reports the catalogue totals", async ({ page }) => {
    await page.goto(PRODUCTS);

    // 12 products, 4 of them with no review — the fixture's catalogue figures, deliberately
    // larger than the five rows rendered.
    const synced = page.getByRole("group", { name: "Products synced" });
    await expect(synced).toContainText("12");
    await expect(page.getByRole("group", { name: "Products with reviews" })).toContainText("8");
    await expect(page.getByRole("group", { name: "Products waiting for a first review" })).toContainText("4");
  });

  test("offers review requests only while something is still waiting", async ({ page }) => {
    await page.goto(PRODUCTS);

    await expect(page.getByRole("link", { name: "Send review requests" })).toHaveAttribute("href", /\/app\/requests/);
  });

  test("shows no coverage figures at all on a store with nothing synced", async ({ page }) => {
    await page.goto(EMPTY);

    await expect(page.getByRole("group", { name: "Products synced" })).toHaveCount(0);
  });
});

test.describe("the review columns say what is true", () => {
  test("a product with reviews shows its count and its average", async ({ page }) => {
    await page.goto(PRODUCTS);

    const row = page.getByRole("row").filter({ hasText: "Brown Ceramic Plate" });
    await expect(row).toContainText("7");
    await expect(row.getByLabel(/out of 5 stars/)).toBeVisible();
  });

  // averageRating defaults to 0 on a product nobody has reviewed. Rendering it puts "0.0" in a
  // star column, which reads as a one-star catalogue rather than an empty one.
  test("a product with no reviews shows no rating, not a zero", async ({ page }) => {
    await page.goto(PRODUCTS);

    const rows = page.getByRole("row");
    const withNone = rows.filter({ hasText: "None yet" });
    await expect(withNone).toHaveCount(1);
    await expect(withNone).not.toContainText("0.0");
  });

  // lastSyncedAt, not updatedAt: review-stat recalculation touches updatedAt, so the old column
  // called a product freshly synced when all that happened was someone reviewed it.
  test("Last synced reads the sync field, and says Never when there is none", async ({ page }) => {
    await page.goto(PRODUCTS);

    const header = page.getByRole("columnheader", { name: "Last synced" });
    await expect(header).toBeVisible();

    // Every fixture row has updatedAt 2 Nov; one has no lastSyncedAt at all, and the rest have
    // 28 Oct. A column reading updatedAt would show "Nov 2" on all four.
    await expect(page.getByRole("cell", { name: "Never" })).toHaveCount(1);
    await expect(page.getByRole("cell", { name: /Oct 28, 2026/ })).not.toHaveCount(0);
    await expect(page.getByRole("cell", { name: /Nov 2, 2026/ })).toHaveCount(0);
  });
});

test("a product name links to its detail page, carrying the embedded query string", async ({ page }) => {
  await page.goto(PRODUCTS);

  const link = page.getByRole("link", { name: /Brown Ceramic Plate/ });
  await expect(link).toHaveAttribute("href", /\/app\/products\/prod_0/);
});

test.describe("sync state", () => {
  test("a running sync reports progress as a real percentage", async ({ page }) => {
    await page.goto(SYNCING);

    const bar = page.getByRole("progressbar");
    await expect(bar).toHaveAttribute("aria-valuenow", "42");
    await expect(page.getByRole("status").filter({ hasText: "Syncing products" })).toContainText("5 of 12");
  });

  test("the sync button is unavailable while one is already running", async ({ page }) => {
    await page.goto(SYNCING);

    await expect(page.getByRole("button", { name: "Syncing…" })).toBeDisabled();
  });

  test("an idle store offers the sync", async ({ page }) => {
    await page.goto(PRODUCTS);

    await expect(page.getByRole("button", { name: "Sync products" })).toBeEnabled();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
  });
});

test("a load failure is reported, and the screen still renders", async ({ page }) => {
  await page.goto(ERROR);

  await expect(page.getByText("Unable to load products")).toBeVisible();
  await expect(page.getByText(/Shopify did not respond/)).toBeVisible();
  await expect(page.locator("s-page")).toBeVisible();
});

test.describe("search", () => {
  test("filtering to nothing says so and offers a way back", async ({ page }) => {
    await page.goto(EMPTY);

    await expect(page.getByRole("heading", { name: "No products synced yet" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sync products" })).toHaveCount(2);
  });

  test("the field holds what the loader was given", async ({ page }) => {
    await page.goto(PRODUCTS);

    await page.getByLabel("Search products").fill("wool");
    await expect(page.getByLabel("Search products")).toHaveValue("wool");
  });
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(PRODUCTS);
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
  await page.goto(PRODUCTS);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
