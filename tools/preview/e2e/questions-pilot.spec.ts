import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The redesign pilot: the first screen whose frame, buttons, badges, fields and modals are
// Polaris web components. Almost nothing here can be checked without a browser — a custom
// element that never upgrades renders as an invisible unknown tag, and `showOverlay()` on an
// un-upgraded element is a TypeError. Both are invisible to the unit suite, which renders to
// static markup and runs no scripts.
const PILOT = "/?screen=questions-next";

test.describe("Customer questions — redesign pilot", () => {
  test("renders through the route's own flag dispatch, with Polaris upgraded", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(PILOT);

    // The heading comes from s-page. If Polaris never loaded, the element is inert and this
    // text is still in the DOM but the page has no frame — so check the upgrade explicitly.
    await expect(page.locator("s-page")).toHaveText(/Customer questions/);
    expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);

    // The legacy screen is the other branch of the same route; it must not be what rendered.
    await expect(page.locator("s-section").first()).toBeVisible();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the legacy screen is still what an unflagged store gets", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/?screen=questions");

    await expect(page.locator("s-page")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Customer questions" })).toBeVisible();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the answer modal opens on a row action, carries that row's answer, and closes", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(PILOT);

    const modal = page.locator("#questions-answer-modal");
    const answer = modal.getByLabel("Your answer");

    await page.getByRole("button", { name: "Edit answer" }).first().click();
    await expect(modal).toBeVisible();
    // Pre-filled from the row, which is the whole reason this cannot be a declarative trigger.
    await expect(answer).not.toHaveValue("");

    await answer.fill("Yes — machine washable at 30 degrees.");
    await expect(answer).toHaveValue("Yes — machine washable at 30 degrees.");

    await modal.getByRole("button", { name: "Cancel" }).click();
    await expect(modal).toBeHidden();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the hide modal offers the real moderation reasons", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(PILOT);

    const modal = page.locator("#questions-hide-modal");

    await page.getByRole("button", { name: "Hide" }).first().click();
    await expect(modal).toBeVisible();
    await expect(modal.getByLabel("Reason for hiding")).toBeVisible();
    await expect(modal.getByRole("button", { name: "Hide question" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  // App Bridge is deliberately absent from the harness, so showToast returns false and the
  // screen must say what happened some other way. This is the fallback actually firing.
  test("reports the result inline when App Bridge is not there to toast it", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(PILOT);

    await page.getByRole("button", { name: "Edit answer" }).first().click();
    await page.locator("#questions-answer-modal").getByRole("button", { name: "Save and publish" }).click();

    await expect(page.locator("s-banner")).toBeVisible();
    await expect(page.locator("#questions-answer-modal")).toBeHidden();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  // Storefront Q&A is off until the merchant turns it on, and the screen says what turning it
  // on does before they press it.
  test("offers to turn storefront questions on, and explains what that does", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(PILOT);

    const section = page.locator("s-section").filter({ hasText: "Questions on your storefront" });
    await expect(section).toContainText("Off");
    await expect(section).toContainText("Turn this on to add a Questions tab to the Product Reviews block");
    await expect(section).toContainText("Questions stay hidden until you answer them");
    await expect(section.locator("s-button")).toHaveText("Turn on");
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("says storefront questions are on, and offers to turn them off", async ({ page }) => {
    await page.goto("/?screen=questions-next-on");

    const section = page.locator("s-section").filter({ hasText: "Questions on your storefront" });
    await expect(section).toContainText("Shoppers can ask from the Questions tab");
    await expect(section.locator("s-button")).toHaveText("Turn off");
  });

  test("promises the asker an email only for an unanswered question with an address", async ({ page }) => {
    await page.goto(PILOT);
    // Row 1 is unanswered in the fixture and has an email address.
    await page.getByRole("button", { name: /^Answer/ }).first().click();
    const details = () => page.locator("#questions-answer-modal s-text-area").evaluate((el) => (el as HTMLElement & { details?: string }).details ?? el.getAttribute("details"));
    await expect.poll(details).toMatch(/We'll email .+ your answer\./);

    // An already-answered question: the asker was emailed the first time, never again.
    await page.locator("#questions-answer-modal").getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Edit answer" }).first().click();
    await expect.poll(details).not.toMatch(/We'll email/);
  });

  test("has an empty state rather than an empty table", async ({ page }) => {
    await page.goto("/?screen=questions-next-empty");

    await expect(page.getByText("No questions yet")).toBeVisible();
    // Scoped by table name: Playwright pierces shadow DOM, so a bare `tbody tr` can match rows
    // inside a Polaris component's own markup.
    await expect(page.getByRole("table", { name: "Customer questions" }).locator("tbody tr")).toHaveCount(0);
  });

  test.describe("responsive", () => {
    for (const width of [1440, 1040, 768, 390]) {
      test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(PILOT);
        await expect(page.locator("s-page")).toBeVisible();

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        // One pixel of slack for sub-pixel rounding at fractional device ratios.
        expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
      });
    }
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.goto(PILOT);
    await expect(page.locator("s-page")).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });
});

// Found in the mobile sweep: at 390px the status and actions columns took the whole table and
// the question column measured 0px wide — a list of badges and buttons with no questions.
test("on a phone the question itself has room, and keeps its status and asker", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?screen=questions-next");

  const question = page.getByText("Does it run true to size?").first();
  await expect(question).toBeVisible();
  const box = await question.boundingBox();
  expect(box!.width, `question text is ${box!.width}px wide`).toBeGreaterThan(120);

  const row = page.getByRole("row").filter({ hasText: "Does it run true to size?" }).first();
  await expect(row.getByText(/Thomas Abernathy-Whitfield ·/)).toBeVisible();
});

// At ~700px the product column left the question 117px. Product now goes first and is shown
// under the question instead.
test("at a cramped width the question keeps room and still names its product", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto("/?screen=questions-next");

  await expect(page.getByRole("columnheader", { name: "Product" })).toBeHidden();
  const header = await page.getByRole("columnheader", { name: "Question" }).boundingBox();
  expect(header!.width).toBeGreaterThan(180);

  const row = page.getByRole("row").filter({ hasText: "Does it run true to size?" }).first();
  // The hidden column cell still holds the name too; the visible one is the line under the question.
  await expect(row.getByText("Merino Wool Crew Neck Sweater", { exact: false }).first()).toBeVisible();
});
