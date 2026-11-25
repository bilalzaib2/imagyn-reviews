import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of the Settings index. That every destination is a real route is
// checked in app/components/settings/settingsCatalog.test.ts, against the filesystem — the
// harness swallows in-app navigation, so a dead link looks perfectly healthy here.
const SETTINGS = "/?screen=settings-next";
const FREE = "/?screen=settings-next-free";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(SETTINGS);

  await expect(page.locator("s-page")).toHaveText(/Settings/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the index that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=settings-index");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test("surfaces every configuration destination, grouped", async ({ page }) => {
  await page.goto(SETTINGS);

  // Thirteen, not the eight the previous index listed: importing, email templates, brand,
  // billing and support were all real screens reachable only from somewhere else.
  await expect(page.getByRole("listitem")).toHaveCount(13);

  for (const group of ["Collecting reviews", "Publishing & moderation", "Growth", "Storefront", "Account"]) {
    await expect(page.getByRole("heading", { name: group, exact: true })).toBeVisible();
  }
});

test.describe("search actually filters", () => {
  test("narrows to the matching settings and says how many", async ({ page }) => {
    await page.goto(SETTINGS);

    await page.getByLabel("Search settings").fill("discount");

    await expect(page.getByRole("status")).toHaveText(/match “discount”/);
    const titles = await page.getByRole("listitem").allTextContents();
    expect(titles.join(" ")).toContain("Coupons");
    expect(titles.join(" ")).not.toContain("Help & support");
  });

  // A merchant looking for structured data does not know the screen is called "Google, SEO & AI".
  test("matches on keywords a merchant would actually type", async ({ page }) => {
    await page.goto(SETTINGS);

    await page.getByLabel("Search settings").fill("schema");
    await expect(page.getByRole("listitem").filter({ hasText: "Google, SEO & AI" })).toBeVisible();
  });

  test("says so plainly when nothing matches, and offers a way back", async ({ page }) => {
    await page.goto(SETTINGS);

    await page.getByLabel("Search settings").fill("zzzznotathing");

    await expect(page.getByRole("heading", { name: "No settings match that" })).toBeVisible();
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page.getByRole("listitem")).toHaveCount(13);
  });

  test("announces the result count, because typing changes the page silently", async ({ page }) => {
    await page.goto(SETTINGS);

    const status = page.getByRole("status");
    await expect(status).toHaveText("");

    await page.getByLabel("Search settings").fill("reminder");
    await expect(status).toHaveText(/\d+ settings? match/);
  });
});

test.describe("status lines are only shown where one is actually known", () => {
  test("request scheduling reports the real schedule", async ({ page }) => {
    await page.goto(SETTINGS);

    const row = page.getByRole("listitem").filter({ hasText: "Request scheduling" });
    await expect(row.getByText(/On · reminders at 3 and 7 days/)).toBeVisible();
  });

  // Rows the loader knows nothing about get no badge, rather than an invented "Configured".
  test("rows with no known state carry no badge", async ({ page }) => {
    await page.goto(SETTINGS);

    const row = page.getByRole("listitem").filter({ hasText: "Product groups" });
    await expect(row.locator("s-badge")).toHaveCount(0);
  });

  test("a Free plan says which things need Pro", async ({ page }) => {
    await page.goto(FREE);

    await expect(
      page.getByRole("listitem").filter({ hasText: "Request scheduling" }).getByText("Pro feature"),
    ).toBeVisible();
    await expect(
      page.getByRole("listitem").filter({ hasText: "Brand & appearance" }).getByText(/needs Pro/),
    ).toBeVisible();
  });
});

test("the whole row is the link, not a button at the end of it", async ({ page }) => {
  await page.goto(SETTINGS);

  const link = page.getByRole("link", { name: /Request scheduling/ });
  await expect(link).toHaveAttribute("href", /\/app\/settings\/requests/);

  const box = await link.boundingBox();
  expect(box, "the row link has no box").not.toBeNull();
  // A row-wide target, not a 90px "Configure" button.
  expect(box!.width).toBeGreaterThan(400);
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SETTINGS);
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
  await page.goto(SETTINGS);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
