import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Request scheduling. Two things matter most: the schedule shown is
// computed from the same values the form will post, and the trigger select that could not
// select anything is gone.
const SCHEDULING = "/?screen=settings-requests-next";
const FREE = "/?screen=settings-requests-next-free";
const OFF = "/?screen=settings-requests-next-off";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(SCHEDULING);

  await expect(page.locator("s-page")).toHaveText(/Request scheduling/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=settings-requests");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test.describe("the drawn schedule", () => {
  test("reports the real stored days", async ({ page }) => {
    await page.goto(SCHEDULING);

    const steps = page.getByRole("listitem");
    await expect(steps.nth(0)).toContainText("Day 7");
    await expect(steps.nth(1)).toContainText("+3 days");
    await expect(steps.nth(2)).toContainText("+7 days");
  });

  // The schedule is derived from the same state the form posts, so editing a field has to move
  // it. A separate hardcoded sentence is exactly what drifts from what the server will do.
  test("follows the fields as they are edited", async ({ page }) => {
    await page.goto(SCHEDULING);

    await page.getByRole("spinbutton", { name: /Wait this many days/ }).fill("2");
    await expect(page.getByRole("listitem").nth(0)).toContainText("Day 2");

    await page.getByRole("spinbutton", { name: "First reminder" }).fill("4");
    await expect(page.getByRole("listitem").nth(1)).toContainText("+4 days");
  });

  // Both reminders are computed from the initial request's own sentAt, not chained off each
  // other — see reviewRequestScheduler.server.ts. The copy has to say so.
  test("says the last reminder counts from the request, not from the first reminder", async ({ page }) => {
    await page.goto(SCHEDULING);

    await expect(page.getByText("Days after the request, not after the first reminder.")).toBeVisible();
  });

  test("marks the reminders off when they are off, rather than hiding the schedule", async ({ page }) => {
    await page.goto(OFF);

    const steps = page.getByRole("listitem");
    await expect(steps.nth(1)).toContainText("Off");
    await expect(steps.nth(1)).toContainText("Not sent.");
    await expect(steps.nth(0)).toContainText("Day 7");
  });

  test("describes a manual request honestly when automation is unavailable", async ({ page }) => {
    await page.goto(FREE);

    await expect(page.getByRole("listitem").nth(0)).toContainText("When you send it");
  });
});

// It offered five options, four labelled "Coming soon", and was disabled so none could be
// picked. One trigger is actually wired.
test.describe("the trigger", () => {
  test("is stated, not offered as a select that cannot select", async ({ page }) => {
    await page.goto(SCHEDULING);

    await expect(page.getByText("Triggered by fulfillment")).toBeVisible();
    await expect(page.getByText("Coming soon")).toHaveCount(0);
    await expect(page.getByRole("combobox")).toHaveCount(0);
  });
});

test.describe("the Pro gate on reminders", () => {
  test("a Free store is told what it does and does not get", async ({ page }) => {
    await page.goto(FREE);

    await expect(page.getByText("Reminders need Pro")).toBeVisible();
    await expect(page.getByText(/initial review request always sends/)).toBeVisible();
    await expect(page.getByRole("link", { name: "See plans" })).toHaveAttribute("href", /\/app\/billing/);
  });

  test("and the switch is unavailable rather than merely ignored", async ({ page }) => {
    await page.goto(FREE);

    await expect(page.getByRole("checkbox", { name: /Send two reminders/ })).toBeDisabled();
  });

  test("a Pro store can turn them on", async ({ page }) => {
    await page.goto(SCHEDULING);

    const toggle = page.getByRole("checkbox", { name: /Send two reminders/ });
    await expect(toggle).toBeEnabled();
    await expect(toggle).toBeChecked();
  });
});

test.describe("validation", () => {
  // The action rejects a final reminder that is not after the first. Rejecting it only on save
  // tells the merchant after the fact.
  test("refuses a last reminder that is not after the first, before saving", async ({ page }) => {
    await page.goto(SCHEDULING);

    await page.getByRole("spinbutton", { name: "Last reminder" }).fill("2");

    await expect(page.getByText("Must be later than the first reminder.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(page.getByRole("status").filter({ hasText: "Fix the reminder days" })).toBeVisible();
  });
});

test.describe("saving", () => {
  test("one Save for the screen, not one per section", async ({ page }) => {
    await page.goto(SCHEDULING);
    await page.getByRole("spinbutton", { name: /Wait this many days/ }).fill("4");

    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(1);
  });

  test("Save appears only once something has changed, and Discard puts it back", async ({ page }) => {
    await page.goto(SCHEDULING);

    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toHaveCount(0);

    const delay = page.getByRole("spinbutton", { name: /Wait this many days/ });
    await delay.fill("4");
    await expect(save).toBeEnabled();

    await page.getByRole("button", { name: "Discard" }).click();
    await expect(delay).toHaveValue("7");
    await expect(save).toHaveCount(0);
  });
});

test("the test email is offered with its own control, separate from Save", async ({ page }) => {
  await page.goto(SCHEDULING);

  const send = page.getByRole("button", { name: "Send test email" });
  await expect(send).toBeDisabled();

  await page.getByRole("textbox", { name: "Send it to" }).fill("owner@example.com");
  await expect(send).toBeEnabled();
});

test("links to Email Studio for the content of the three emails", async ({ page }) => {
  await page.goto(SCHEDULING);

  await expect(page.getByRole("link", { name: "Email Studio" })).toHaveAttribute("href", /\/app\/email-studio/);
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SCHEDULING);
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
  await page.goto(SCHEDULING);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
