import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Coupons. The two things it most has to get right are both about not
// claiming more than it knows: a fixed-amount discount is not dollars, and ending a campaign
// cannot be undone.
const COUPONS = "/?screen=settings-coupons-next";
const EMPTY = "/?screen=settings-coupons-next-empty";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(COUPONS);

  await expect(page.locator("s-page")).toHaveText(/Coupons/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=settings-coupons");

  await expect(page.locator("s-page")).toHaveCount(0);
});

// Nothing in this loader knows the store's currency — CouponRecord has no currency field — so
// the "$5.00 off" the shipped screen printed was a guess, and wrong for every store not
// pricing in dollars.
test.describe("money", () => {
  test("states a fixed amount without inventing a currency symbol", async ({ page }) => {
    await page.goto(COUPONS);

    const row = page.getByRole("listitem").filter({ hasText: "Winter photo reviews" });
    await expect(row).toContainText("5 off");
    await expect(row).not.toContainText("$");
  });

  test("names the unit in words where the amount is entered", async ({ page }) => {
    await page.goto(COUPONS);

    await page.getByRole("combobox", { name: "Discount type" }).selectOption("fixed_amount");
    await expect(page.getByText("In your store's own currency.")).toBeVisible();
  });

  test("a percentage is still a percentage", async ({ page }) => {
    await page.goto(COUPONS);

    await expect(page.getByRole("listitem").filter({ hasText: "Thanks for reviewing" })).toContainText("10% off");
  });
});

test.describe("campaign state drives the controls", () => {
  test("an active campaign can be paused or ended, not activated again", async ({ page }) => {
    await page.goto(COUPONS);

    const row = page.getByRole("listitem").filter({ hasText: "Thanks for reviewing" }).first();
    await expect(row.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(row.getByRole("button", { name: "End" })).toBeVisible();
    await expect(row.getByRole("button", { name: "Activate" })).toHaveCount(0);
  });

  // A paused campaign already has a Shopify discount behind it, so bringing it back is a
  // resume rather than a first activation.
  test("a paused campaign offers Resume, and a draft offers Activate", async ({ page }) => {
    await page.goto(COUPONS);

    await expect(
      page.getByRole("listitem").filter({ hasText: "Winter photo reviews" }).getByRole("button", { name: "Resume" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: "Draft — spring campaign" })
        .getByRole("button", { name: "Activate" }),
    ).toBeVisible();
  });

  test("only an active campaign can issue a personal code", async ({ page }) => {
    await page.goto(COUPONS);

    await expect(page.getByRole("textbox", { name: /Issue a personal code/ })).toHaveCount(1);
  });

  // A draft has no Shopify discount yet, so there is no code to show or open.
  test("a draft shows no code and no Shopify link", async ({ page }) => {
    await page.goto(COUPONS);

    const row = page.getByRole("listitem").filter({ hasText: "Draft — spring campaign" });
    await expect(row.getByRole("link", { name: "Open it in Shopify" })).toHaveCount(0);
  });
});

// window.confirm is a browser dialog inside an iframe, and it was guarding the one
// irreversible action on the screen.
test.describe("ending a campaign", () => {
  test("asks in a modal that says it cannot be undone, and points at Pause", async ({ page }) => {
    await page.goto(COUPONS);
    await page.getByRole("listitem").filter({ hasText: "Thanks for reviewing" }).first()
      .getByRole("button", { name: "End" })
      .click();

    const modal = page.locator("#coupons-end-modal");
    await expect(modal).toContainText("cannot be reactivated");
    await expect(modal).toContainText("use Pause instead");
    await expect(modal.getByRole("button", { name: "Keep campaign" })).toBeVisible();
  });

  // A draft never reached Shopify, so there is nothing there to end: it offers Delete draft,
  // and the prompt says so rather than talking about a campaign that is "running".
  test("a draft is deleted rather than ended, and the prompt says why", async ({ page }) => {
    await page.goto(COUPONS);
    const row = page.getByRole("listitem").filter({ hasText: "Draft — spring campaign" });
    await expect(row.getByRole("button", { name: "End" })).toHaveCount(0);
    await row.getByRole("button", { name: "Delete draft" }).click();

    const modal = page.locator("#coupons-end-modal");
    await expect(modal).toHaveAttribute("heading", "Delete this draft?");
    await expect(modal).toContainText("nothing exists in Shopify");
    await expect(modal).not.toContainText("running");
    await expect(modal.getByRole("button", { name: "Keep draft" })).toBeVisible();
    await expect(modal.getByRole("button", { name: "Delete draft" })).toBeVisible();
  });

  // Pause is reversible, so it is deliberately not confirmed.
  test("pausing is not confirmed", async ({ page }) => {
    await page.goto(COUPONS);

    const modal = page.locator("#coupons-end-modal");
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(modal).not.toBeVisible();
  });
});

test.describe("personal codes", () => {
  test("are listed behind a disclosure, with their outcome", async ({ page }) => {
    await page.goto(COUPONS);

    await page.getByText("3 personal codes", { exact: true }).click();
    await expect(page.getByRole("table", { name: /Personal codes issued for Thanks for reviewing/ })).toBeVisible();
  });

  // CouponRedemption.discountCode is only set once Shopify's own mutation returned one, so a
  // failed issue has no code — and no Check usage or Revoke to offer.
  test("offer Check usage and Revoke only where there is a real code to act on", async ({ page }) => {
    await page.goto(COUPONS);
    await page.getByText("3 personal codes", { exact: true }).click();

    const table = page.getByRole("table", { name: /Personal codes issued/ });
    const failedRow = table.getByRole("row").filter({ hasText: "Failed" });
    await expect(failedRow).toHaveCount(1);
    await expect(failedRow.getByRole("button", { name: "Revoke" })).toHaveCount(0);
  });
});

test.describe("creating a campaign", () => {
  // Compared by position rather than by heading order: an s-section's heading reaches the
  // accessibility tree as the element's name, but its text lives in the shadow root, so
  // reading heading text content returns empty strings.
  test("the campaigns come first and the form second", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 2400 });
    await page.goto(COUPONS);

    const campaigns = await page.getByRole("group", { name: "Campaigns: 3" }).boundingBox();
    const nameField = await page.getByRole("textbox", { name: /What is it called/ }).boundingBox();

    expect(campaigns, "the campaign figures have no box").not.toBeNull();
    expect(nameField, "the name field has no box").not.toBeNull();
    expect(campaigns!.y).toBeLessThan(nameField!.y);
  });

  test("needs a name, and says the campaign starts as a draft", async ({ page }) => {
    await page.goto(COUPONS);

    const create = page.getByRole("button", { name: "Create as a draft" });
    await expect(create).toBeDisabled();

    await page.getByRole("textbox", { name: /What is it called/ }).fill("Spring sale");
    await expect(create).toBeEnabled();
  });

  // "More options" was a checkbox that revealed three fields.
  test("the limits are a disclosure, closed to begin with", async ({ page }) => {
    await page.goto(COUPONS);

    const limits = page.locator("details").filter({ hasText: "Limits" });
    await expect(limits).not.toHaveAttribute("open", "");
    await expect(page.getByRole("spinbutton", { name: "Uses per customer" })).toHaveCount(0);

    await limits.getByText("Limits").click();
    await expect(page.getByRole("spinbutton", { name: "Uses per customer" })).toBeVisible();
  });
});

test("counts the campaigns, the live ones and the codes issued", async ({ page }) => {
  await page.goto(COUPONS);

  await expect(page.getByRole("group", { name: "Campaigns: 3" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Live right now: 1" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Personal codes issued: 3" })).toBeVisible();
});

test("an empty store is told what a draft means", async ({ page }) => {
  await page.goto(EMPTY);

  await expect(page.getByRole("heading", { name: "No campaigns yet" })).toBeVisible();
  await expect(page.getByText(/nothing in Shopify, until you activate it/)).toBeVisible();
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(COUPONS);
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
  await page.goto(COUPONS);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
