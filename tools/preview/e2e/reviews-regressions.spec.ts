import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// Regressions found reviewing the Stage 2 workspace against the screen it replaces, each
// pinned here so it cannot come back quietly.
//
// Two of them were invisible to every other kind of test: a menu item that is in the DOM, has
// the right text and the right href, and simply never renders, because `s-menu` keeps only its
// `s-button` children. The unit suite saw the markup and was satisfied.
const REVIEWS = "/?screen=reviews-next";

// The actions these cover were, between them, unreachable: `s-menu` renders only its
// `s-button` children, so an `s-link` item vanished without a trace, and its items never reach
// the accessibility tree at all in a browser without the `commandFor` invoker API. Both now
// sit in the open, which is also why these tests can see them.
test.describe("every action is reachable without opening anything", () => {
  test("Import reviews is on the page and is a real link", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REVIEWS);

    const item = page.getByRole("link", { name: "Import reviews" });
    await expect(item).toBeVisible();
    await expect(item).toHaveAttribute("href", /\/app\/settings\/import/);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("Export reviews stays a button, because it downloads rather than navigates", async ({ page }) => {
    await page.goto(REVIEWS);

    await expect(page.getByRole("button", { name: "Export reviews" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Export reviews" })).toHaveCount(0);
  });

  test("Edit review is in the detail panel and is a real link to that review", async ({ page }) => {
    const problems = collectProblems(page);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);

    await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();
    const panel = page.getByRole("complementary", { name: "Review details" });

    const item = panel.getByRole("link", { name: "Edit review" });
    await expect(item).toBeVisible();
    await expect(item).toHaveAttribute("href", /\/app\/reviews\/[^/]+\/edit/);
    await expect(panel.getByRole("button", { name: "Delete review" })).toBeVisible();

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("every footer action is reachable by keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);
    await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();

    const panel = page.getByRole("complementary", { name: "Review details" });
    for (const name of ["Reject", "Archive", "Unfeature", "Edit review", "Delete review"]) {
      const control = panel.getByRole(name === "Edit review" ? "link" : "button", { name, exact: true });
      await control.focus();
      await expect(control, `${name} cannot take focus`).toBeFocused();
    }
  });
});

test.describe("the queue says what it is doing", () => {
  test("announces loading and shows a skeleton while a filter is in flight", async ({ page }) => {
    await page.goto("/?screen=reviews-next-slow");
    await expect(page.getByRole("table", { name: "Reviews" })).toBeVisible();

    // A status filter is a real navigation, which is where the wait a merchant notices is.
    await page.getByRole("group", { name: "Filter reviews by status" }).getByRole("button", { name: /^Pending/ }).click();

    const status = page.getByRole("status");
    await expect(status).toHaveText(/Refreshing reviews/);
    // The skeleton is decoration; the live region above is what a screen reader hears.
    await expect(page.getByRole("table", { name: "Reviews" })).toBeHidden();

    await expect(page.getByRole("table", { name: "Reviews" })).toBeVisible({ timeout: 10_000 });
    await expect(status).toHaveText("");
  });

  test("the live region is present but silent when nothing is loading", async ({ page }) => {
    await page.goto(REVIEWS);

    await expect(page.getByRole("status")).toHaveCount(1);
    await expect(page.getByRole("status")).toHaveText("");
  });
});

test.describe("a failed load is recoverable", () => {
  test("replaces the table with an error that offers a retry", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/?screen=reviews-next-error");

    const alert = page.getByRole("alert");
    await expect(alert).toHaveCount(1);
    await expect(alert).toContainText("Unable to load reviews");
    await expect(alert).toContainText("The database did not respond in time.");
    await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();

    await expect(page.getByRole("table", { name: "Reviews" })).toHaveCount(0);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  // The counts come from the query that failed, so "Showing 1–0 of 83" is a number the app
  // cannot stand behind, and paging through a page that never arrived is meaningless.
  test("shows no counts and no pagination it cannot stand behind", async ({ page }) => {
    await page.goto("/?screen=reviews-next-error");

    await expect(page.getByText(/Showing \d/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Previous" })).toHaveCount(0);
  });

  test("the error state has no serious or critical accessibility violations", async ({ page }) => {
    await page.goto("/?screen=reviews-next-error");
    await expect(page.getByRole("alert").first()).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help}`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });
});

test.describe("the AI voice is offered wherever the AI can be asked to write", () => {
  /** A review with no reply yet, so the panel shows the prompt rather than the published one. */
  async function openUnreplied(page: import("@playwright/test").Page) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);
    await page.getByRole("row", { name: /Not what I expected/ }).first().click();
    await expect(page.getByText("Not replied to yet.")).toBeVisible();
  }

  test("beside Draft with AI before a reply is being written", async ({ page }) => {
    await openUnreplied(page);

    const panel = page.getByRole("complementary", { name: "Review details" });
    await expect(panel.getByRole("button", { name: "Draft with AI" })).toBeVisible();
    await expect(panel.getByLabel("AI voice")).toBeVisible();
  });

  test("and inside the editor, carrying the choice across", async ({ page }) => {
    await openUnreplied(page);
    const panel = page.getByRole("complementary", { name: "Review details" });

    await panel.getByLabel("AI voice").selectOption({ index: 1 });
    const chosen = await panel.getByLabel("AI voice").inputValue();

    await panel.getByRole("button", { name: "Write a reply" }).click();
    await expect(panel.getByRole("textbox", { name: "Your reply" })).toBeVisible();
    // One piece of state, two places it is shown — not two selects that can disagree.
    await expect(panel.getByLabel("AI voice")).toHaveValue(chosen);
  });
});

test("the reply editor's actions are not hidden behind the moderation bar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(REVIEWS);
  await page.getByRole("row", { name: /Not what I expected/ }).first().click();

  const panel = page.getByRole("complementary", { name: "Review details" });
  await panel.getByRole("button", { name: "Write a reply" }).click();

  const publish = panel.getByRole("button", { name: "Publish reply" });
  await expect(publish).toBeVisible();
  await page.waitForTimeout(250);

  // Visible is not enough: the moderation bar and the scrolling body share the panel, so a
  // button can be "visible" and still sit under the bar. The bar now heads the panel (it moved
  // up so Approve / Reject are never below the fold), so the reply's button must start below it.
  const [button, bar] = await Promise.all([
    publish.boundingBox(),
    panel.getByRole("button", { name: "Approve" }).boundingBox(),
  ]);

  expect(button, "Publish reply has no box").not.toBeNull();
  expect(bar, "the moderation bar has no box").not.toBeNull();
  expect(
    button!.y,
    `Publish reply starts at ${button!.y}, under the bar that ends at ${bar!.y + bar!.height}`,
  ).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
});

test.describe("a review is linked to its product", () => {
  test("from the detail panel", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);
    await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();

    const panel = page.getByRole("complementary", { name: "Review details" });
    const link = panel.getByRole("link", { name: /Brown Ceramic Plate/ });

    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /\/app\/products\/prod_/);
  });

  test("and from the list, without the click also opening the review", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);

    const link = page.getByRole("cell").getByRole("link", { name: /Brown Ceramic Plate/ }).first();
    await expect(link).toHaveAttribute("href", /\/app\/products\/prod_/);

    // The cell is marked interactive, so the row's own handler must not fire underneath it.
    await link.click();
    await expect(page.getByRole("complementary", { name: "Review details" })).toHaveCount(0);
  });
});

test.describe("featuring is a decision a merchant can make from the queue", () => {
  test("the panel offers it, labelled for what it would do", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);

    const panel = page.getByRole("complementary", { name: "Review details" });

    // The first fixture review is featured; the second is not.
    await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();
    await expect(panel.getByRole("button", { name: "Unfeature" })).toBeVisible();

    await page.getByRole("row", { name: /Good but the sizing runs small/ }).first().click();
    await expect(panel.getByRole("button", { name: "Feature", exact: true })).toBeVisible();
  });
});

test("the screen that shipped is untouched by all of this", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto("/?screen=reviews");

  // Still Polaris React, still its own header, still its own menus.
  await expect(page.locator("s-page")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Reviews" })).toBeVisible();

  // Its own More menu is a Polaris React Popover, which is unaffected by any of this.
  await page.getByRole("button", { name: /More/ }).first().click();
  await expect(page.getByRole("button", { name: "Import reviews" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export reviews" })).toBeVisible();

  expect(problems, problems.join("\n")).toEqual([]);
});

// The first click after a page load used to do nothing. The debounced search effect ran on
// mount and navigated to the URL the page was already on; the loader ran again and the table
// swapped to skeleton rows for the round trip, so the click landed on a skeleton. Nothing should
// navigate until the merchant changes the search.
test("loading the queue does not reload it, so the first click opens a review", async ({ page }) => {
  await page.goto(REVIEWS);
  await expect(page.getByRole("row").nth(1)).toBeVisible();
  // Past the 280ms debounce that used to fire the navigation.
  await page.waitForTimeout(800);

  expect(await page.evaluate(() => (window as unknown as { __harnessLoaderRuns?: number }).__harnessLoaderRuns)).toBe(1);
});

test("loading Products does not reload it either", async ({ page }) => {
  await page.goto("/?screen=products-next");
  await page.waitForTimeout(800);

  expect(await page.evaluate(() => (window as unknown as { __harnessLoaderRuns?: number }).__harnessLoaderRuns)).toBe(1);
});
