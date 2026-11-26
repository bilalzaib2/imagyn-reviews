import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Analytics. A reporting screen's only job is to be true, so most of
// these tests are about what it refuses to claim rather than what it draws.
const ANALYTICS = "/?screen=analytics-next";
const EMPTY = "/?screen=analytics-next-empty";
const FREE = "/?screen=analytics-next-free";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(ANALYTICS);

  await expect(page.locator("s-page")).toHaveText(/Analytics/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=analytics");

  await expect(page.locator("s-page")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /Analytics/ })).toBeVisible();
});

test.describe("the figures are honest", () => {
  test("completion rate is a percentage of what was actually sent", async ({ page }) => {
    await page.goto(ANALYTICS);

    const tile = page.getByRole("group", { name: /^Completion rate/ });
    await expect(tile).toHaveAccessibleName(/39%/);
    await expect(tile).toHaveAccessibleName(/83 of 212 sent/);
  });

  // A rate with a zero denominator describes nothing, and 0% reads as a failure that did not
  // happen.
  test("withholds the rate rather than printing 0% when nothing was sent", async ({ page }) => {
    await page.goto(EMPTY);

    const tile = page.getByRole("group", { name: /^Completion rate/ });
    await expect(tile).toHaveAccessibleName(/no requests sent in this period/);
    await expect(tile).not.toHaveAccessibleName(/0%/);
  });

  test("the rating distribution's shares sum to a whole", async ({ page }) => {
    await page.goto(ANALYTICS);

    const names = await page.getByRole("listitem").filter({ hasText: /★/ }).evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("aria-label") ?? ""),
    );

    expect(names.length).toBe(5);
    const total = names.reduce((sum, name) => sum + Number(name.match(/(\d+)%$/)?.[1] ?? 0), 0);
    expect(total, `shares summed to ${total}%`).toBeGreaterThanOrEqual(97);
    expect(total, `shares summed to ${total}%`).toBeLessThanOrEqual(103);
  });
});

test.describe("the trend chart", () => {
  // A chart that exists only as a picture is decoration. The same series is in the DOM as a
  // table, so a screen-reader user gets the figures and not just the shape.
  test("publishes its series as a real table for assistive technology", async ({ page }) => {
    await page.goto(ANALYTICS);

    const table = page.getByRole("table", { name: "Reviews collected by day" });
    await expect(table.locator("tbody tr")).toHaveCount(14);
  });

  test("carries an accessible summary naming the real total and peak", async ({ page }) => {
    await page.goto(ANALYTICS);

    const chart = page.getByRole("img", { name: /Reviews collected/ }).first();
    await expect(chart).toHaveAccessibleName(/\d+ in total/);
    await expect(chart).toHaveAccessibleName(/peaking at \d+/);
  });

  // The two charts showed an identical shape because the fixture handed both the same array.
  // That is what fabricated data looks like, which is the one thing this screen must not.
  test("draws two different series, not the same one twice", async ({ page }) => {
    await page.goto(ANALYTICS);

    const paths = await page.locator("svg path").evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("d") ?? "").filter((d) => d.startsWith("M")),
    );

    const unique = new Set(paths);
    expect(unique.size, "both charts drew the same path").toBeGreaterThan(1);
  });

  test("says so plainly when there is nothing to plot", async ({ page }) => {
    await page.goto(EMPTY);

    await expect(page.getByText("No reviews were collected in this period.")).toBeVisible();
    await expect(page.getByRole("img", { name: /Reviews collected/ })).toHaveCount(0);
  });
});

test.describe("plan gating is stated once, not scattered", () => {
  test("a Free plan keeps every free figure and loses only the Pro sections", async ({ page }) => {
    await page.goto(FREE);

    // Still present on Free.
    await expect(page.getByRole("group", { name: /^Reviews collected/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Rating distribution" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Reviews over time" })).toBeVisible();

    // Pro-only.
    await expect(page.getByRole("heading", { name: "What converts" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Time to review" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "AI digest by product" })).toHaveCount(0);
  });

  test("and explains the difference with a way to act on it", async ({ page }) => {
    await page.goto(FREE);

    await expect(page.getByRole("heading", { name: /Conversion insights are a Pro feature/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Compare plans" })).toHaveAttribute("href", /\/app\/billing/);
  });
});

test("the date range drives the loader through the URL", async ({ page }) => {
  // The delayed screen: with an instant loader the busy state is real but flashes too fast
  // for any assertion to catch, which would make this test pass or fail on timing.
  await page.goto("/?screen=analytics-next-slow");

  // The loader already reads `range` from the query string, so changing it is a real
  // navigation rather than a client-side filter over data the server never re-queried.
  await page.getByLabel("Date range").selectOption("7d");
  await expect(page.getByRole("status")).toHaveText(/Refreshing analytics/);
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(ANALYTICS);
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
  await page.goto(ANALYTICS);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});

// Found in the real admin on Verve Online.
test.describe("fixes from the embedded-admin check", () => {
  // The count is scoped to the selected range. "in total" said the opposite, and read
  // "0 created in total" on a store with 55 requests.
  test("says the request count is for the period, not the store", async ({ page }) => {
    await page.goto(ANALYTICS);

    await expect(page.getByText(/created in this period/)).toBeVisible();
    await expect(page.getByText(/created in total/)).toHaveCount(0);
  });

  test("carries no Reviews workspace tabs", async ({ page }) => {
    await page.goto(ANALYTICS);

    await expect(page.getByRole("navigation", { name: "Reviews workspace" })).toHaveCount(0);
  });
});
