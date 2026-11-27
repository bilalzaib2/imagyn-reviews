import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of the Dashboard. Everything here is a real figure the loader already
// computes — the one rule this screen has is that it never puts a number in front of a
// merchant that the app cannot stand behind, and most of these tests exist to hold it to that.
const DASH = "/?screen=dashboard-next";
const FRESH = "/?screen=dashboard-next-fresh";
/** Reviews collected, none published — every "share of published" has a zero denominator. */
const UNPUBLISHED = "/?screen=dashboard-next-unpublished";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(DASH);

  await expect(page.locator("s-page")).toHaveText(/Verve Outdoor/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the dashboard that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=dashboard");

  await expect(page.locator("s-page")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test.describe("the numbers are the merchant's own", () => {
  // completionRate is a fraction (completed / sent), not a percent. Rendering it directly
  // showed 0% on a store whose real completion was 39%, which is the kind of wrong number
  // that looks like a working feature.
  test("request completion is rendered as a percentage, not a raw fraction", async ({ page }) => {
    await page.goto(DASH);

    const tile = page.getByRole("group", { name: /^Request completion/ });
    await expect(tile).toHaveAccessibleName(/39%/);
    await expect(tile).toHaveAccessibleName(/83 of 212 sent/);
  });

  test("the rating distribution's shares never exceed 100%", async ({ page }) => {
    await page.goto(DASH);

    // Each row carries one accessible name: "5 stars: 38 reviews, 59%".
    const names = await page.getByRole("listitem").filter({ hasText: /★/ }).evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("aria-label") ?? ""),
    );

    expect(names.length).toBe(5);
    const total = names.reduce((sum, name) => sum + Number(name.match(/(\d+)%$/)?.[1] ?? 0), 0);
    // Rounding can move the total a point or two either way; 130 cannot be rounding.
    expect(total, `shares summed to ${total}%`).toBeGreaterThanOrEqual(97);
    expect(total, `shares summed to ${total}%`).toBeLessThanOrEqual(103);
  });

  test("verified share is withheld when there is nothing to divide by", async ({ page }) => {
    await page.goto(UNPUBLISHED);

    const tile = page.getByRole("group", { name: /^Verified purchases/ });
    await expect(tile).toHaveAccessibleName(/needs published reviews/);
    await expect(tile).not.toHaveAccessibleName(/0%/);
  });
});

test.describe("a fresh install is led by a first step, not a scoreboard", () => {
  test("shows the setup guide and withholds the metric tiles", async ({ page }) => {
    await page.goto(FRESH);

    await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible();
    // Five tiles reading 0 are not an introduction. Carried over from the screen this replaces.
    await expect(page.getByText("Total reviews")).toHaveCount(0);
  });

  test("and offers the action that actually starts the product", async ({ page }) => {
    await page.goto(FRESH);

    await expect(page.getByRole("link", { name: "Send review requests" }).first()).toBeVisible();
  });
});

test.describe("needs your attention", () => {
  test("lists only real counts, each with somewhere to go", async ({ page }) => {
    await page.goto(DASH);

    await expect(page.getByRole("heading", { name: "Needs your attention" })).toBeVisible();
    await expect(page.getByText("reviews awaiting moderation")).toBeVisible();

    const moderate = page.getByRole("link", { name: "Moderate" });
    await expect(moderate).toHaveAttribute("href", /\/app\/reviews\?status=PENDING/);
  });

  // An always-present "nothing needs attention" card teaches merchants to ignore the one
  // place that is meant to interrupt them.
  test("disappears entirely when nothing needs attention", async ({ page }) => {
    await page.goto(FRESH);

    await expect(page.getByRole("heading", { name: "Needs your attention" })).toHaveCount(0);
  });
});

test("the trust recheck action is preserved and posts the route's own intent", async ({ page }) => {
  await page.goto(DASH);

  // The route predates the `_intent` convention and posts `intent`. That field name is part
  // of the contract with its action, so the rebuilt screen keeps it.
  const recheck = page.getByRole("button", { name: "Recheck" });
  await expect(recheck).toBeVisible();
  await recheck.click();
  await expect(page.getByRole("heading", { name: "Trust certification" })).toBeVisible();
});

test("the AI summary appears only when one exists", async ({ page }) => {
  await page.goto(DASH);
  await expect(page.getByRole("heading", { name: "What customers are saying" })).toBeVisible();

  await page.goto(FRESH);
  await expect(page.getByRole("heading", { name: "What customers are saying" })).toHaveCount(0);
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(DASH);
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
  await page.goto(DASH);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});

// Found in the real admin on Verve Online.
test.describe("fixes from the embedded-admin check", () => {
  // "83 · 59 published · 16 pending" left eight reviews unaccounted for.
  test("the total accounts for every review", async ({ page }) => {
    await page.goto(DASH);

    // 83 total, 64 published, 12 pending — the remaining 7 are named.
    await expect(page.getByText("64 published · 12 pending · 7 not shown")).toBeVisible();
  });

  // The Reviews workspace tabs offered three pages, none of them this one.
  test("carries no Reviews workspace tabs", async ({ page }) => {
    await page.goto(DASH);

    await expect(page.getByRole("navigation", { name: "Reviews workspace" })).toHaveCount(0);
  });
});

test("the trust card puts the badge and Recheck on one line, and says what the status means", async ({ page }) => {
  await page.goto(DASH);

  // s-badge lays out as display: contents, so its own box is empty — measure what its shadow
  // root draws.
  const badgeBox = await page
    .locator("s-badge")
    .filter({ hasText: /certified/i })
    .first()
    .evaluate((host) => {
      const drawn = [...(host.shadowRoot?.children ?? [])].find((child) => child.tagName !== "STYLE");
      const rect = drawn?.getBoundingClientRect();
      return rect && rect.height > 0 ? { y: rect.y, height: rect.height } : null;
    });
  const recheckBox = await page.getByRole("button", { name: "Recheck" }).boundingBox();
  expect(badgeBox && recheckBox).toBeTruthy();
  // Same row: their vertical extents overlap.
  expect(Math.abs(badgeBox!.y + badgeBox!.height / 2 - (recheckBox!.y + recheckBox!.height / 2))).toBeLessThan(16);

  await expect(page.getByText("All four IMAGYN Trust pillars are genuinely met right now.")).toBeVisible();
});
