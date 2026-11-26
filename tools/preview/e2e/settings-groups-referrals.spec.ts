import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuilds of Product groups and Referrals.
const GROUPS = "/?screen=settings-product-groups-next";
const GROUPS_EMPTY = "/?screen=settings-product-groups-next-empty";
const REFERRALS = "/?screen=settings-referrals-next";
const REFERRALS_EMPTY = "/?screen=settings-referrals-next-empty";

test.describe("Product groups", () => {
  test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(GROUPS);

    await expect(page.locator("s-page")).toHaveText(/Product groups/);
    expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
    await page.goto("/?screen=settings-product-groups");

    await expect(page.locator("s-page")).toHaveCount(0);
  });

  test("says what grouping actually does, at the top", async ({ page }) => {
    await page.goto(GROUPS);

    await expect(page.getByText(/a review left on any one of them shows on all of them/)).toBeVisible();
  });

  test("lists the groups with their products", async ({ page }) => {
    await page.goto(GROUPS);

    await expect(page.getByText("Ceramic plates", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(2);
  });

  // It was the one destructive action on the screen and it submitted on click, with no
  // confirmation at all.
  test.describe("deleting a group", () => {
    test("asks first, and says what happens to the products", async ({ page }) => {
      await page.goto(GROUPS);
      await page.getByRole("button", { name: "Delete" }).click();

      const modal = page.locator("#product-groups-delete-modal");
      await expect(modal).toContainText("The 2 products in “Ceramic plates” stop sharing reviews");
      await expect(modal).toContainText("every review on them, are untouched");
      await expect(modal.getByRole("button", { name: "Keep the group" })).toBeVisible();
    });

    // The tone lives on the s-button host; getByRole reaches the native button inside its
    // shadow root, which does not carry it.
    test("is offered as the destructive action it is", async ({ page }) => {
      await page.goto(GROUPS);

      // Two: the row's Delete, and the confirm button inside the modal.
      await expect(page.locator('s-button[tone="critical"]')).toHaveCount(2);
      await expect(page.locator('s-button[tone="critical"]').first()).toHaveText("Delete");
    });
  });

  // A group with fewer than two products shares reviews with nothing. Saying that is the
  // difference between a label and an explanation.
  test("tells a merchant when a group is not doing anything yet", async ({ page }) => {
    await page.goto(GROUPS_EMPTY);

    await expect(page.getByRole("heading", { name: "Nothing grouped yet" })).toBeVisible();
    await expect(page.getByText(/then add the products that should share their reviews/)).toBeVisible();
  });

  test("creating a group needs a name", async ({ page }) => {
    await page.goto(GROUPS_EMPTY);

    const create = page.getByRole("button", { name: "Create group" });
    await expect(create).toBeDisabled();

    await page.getByRole("textbox", { name: "Group name" }).fill("Classic Tee");
    await expect(create).toBeEnabled();
  });

  test("renaming happens in place, and can be abandoned", async ({ page }) => {
    await page.goto(GROUPS);

    await page.getByRole("button", { name: "Rename" }).click();
    const field = page.getByRole("textbox", { name: "Group name" }).nth(1);
    await expect(field).toHaveValue("Ceramic plates");

    await field.fill("Plates");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Ceramic plates", { exact: true })).toBeVisible();
  });

  test("the add-product control names the group it adds to", async ({ page }) => {
    await page.goto(GROUPS);

    await expect(page.getByRole("combobox", { name: "Add a product to Ceramic plates" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(GROUPS);
    await expect(page.locator("s-page")).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });

  for (const width of [1440, 1040, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(GROUPS);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }
});

test.describe("Referrals", () => {
  test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REFERRALS);

    await expect(page.locator("s-page")).toHaveText(/Referrals/);
    expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
    await page.goto("/?screen=settings-referrals");

    await expect(page.locator("s-page")).toHaveCount(0);
  });

  // Four controls in a column do not say who pays what to whom.
  test.describe("the sentence describing the arrangement", () => {
    test("states both sides from the stored values", async ({ page }) => {
      await page.goto(REFERRALS);

      await expect(
        page.getByText(/new customer gets 15% off their first order/),
      ).toBeVisible();
      await expect(page.getByText(/customer who referred them gets 10% off their next one/)).toBeVisible();
    });

    test("follows the fields as they are edited", async ({ page }) => {
      await page.goto(REFERRALS);

      await page.getByRole("spinbutton", { name: "Percentage" }).first().fill("20");
      await expect(page.getByText(/new customer gets 20% off/)).toBeVisible();
    });

    test("mentions the order minimum only when there is one", async ({ page }) => {
      await page.goto(REFERRALS);

      await expect(page.getByText(/and is over/)).toHaveCount(0);

      await page.getByRole("spinbutton", { name: /Only count orders above/ }).fill("50");
      await expect(page.getByText(/and is over 50/)).toBeVisible();
    });
  });

  // Counted from the records the loader already returned; nothing extra is fetched.
  test("totals the codes, the orders that used them and the rewards issued", async ({ page }) => {
    await page.goto(REFERRALS);

    await expect(page.getByRole("group", { name: "Codes given out: 2" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Orders that used one: 3" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Referrers rewarded: 2" })).toBeVisible();
  });

  test("shows each code set apart, and falls back to the email when there is no name", async ({ page }) => {
    await page.goto(REFERRALS);

    await expect(page.getByText("AMELIA-4F2X")).toBeVisible();
    await expect(page.getByText("Amelia Hartley")).toBeVisible();
    await expect(page.getByText("jonas.p@example.com")).toBeVisible();
  });

  test("a code nobody has used reads as nothing yet, not as a failure", async ({ page }) => {
    await page.goto(REFERRALS);

    const row = page.getByRole("listitem").filter({ hasText: "JONAS-9QK1" });
    await expect(row).toContainText("0 orders used it");
    await expect(row).toContainText("0 rewards issued");
  });

  test("offers a conversion check per code", async ({ page }) => {
    await page.goto(REFERRALS);

    await expect(page.getByRole("button", { name: "Check for new orders" })).toHaveCount(2);
  });

  test("a store with the program off hides the code creator but keeps the settings", async ({ page }) => {
    await page.goto(REFERRALS_EMPTY);

    await expect(page.getByRole("checkbox", { name: /Run a referral program/ })).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Create a code" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "No codes yet" })).toBeVisible();
    await expect(page.getByText(/Turn the program on above/)).toBeVisible();
  });

  test("creating a code needs an email", async ({ page }) => {
    await page.goto(REFERRALS);

    const create = page.getByRole("button", { name: "Create a code" });
    await expect(create).toBeDisabled();

    await page.getByRole("textbox", { name: "Their email" }).fill("someone@example.com");
    await expect(create).toBeEnabled();
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REFERRALS);
    await expect(page.locator("s-page")).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });

  for (const width of [1440, 1040, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(REFERRALS);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }
});
