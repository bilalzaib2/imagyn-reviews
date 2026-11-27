import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuilds of Trust & certification and Review rewards. They are in one file
// because they share one stylesheet and one shape, and because the thing each has to get right
// is the same: say what is true of this store and nothing more.
const TRUST = "/?screen=settings-trust-next";
const REWARDS = "/?screen=settings-rewards-next";
const REWARDS_OFF = "/?screen=settings-rewards-next-off";

test.describe("Trust & certification", () => {
  test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(TRUST);

    await expect(page.locator("s-page")).toHaveText(/Trust & certification/);
    expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
    await page.goto("/?screen=settings-trust");

    await expect(page.locator("s-page")).toHaveCount(0);
  });

  test("states where the store stands, and when it was last worked out", async ({ page }) => {
    await page.goto(TRUST);

    await expect(page.getByText("Last checked", { exact: false })).toBeVisible();
    await expect(page.getByRole("group", { name: "Verified reviews: 51" })).toBeVisible();
    await expect(page.getByRole("group", { name: /Average rating of verified reviews: 4\.7/ })).toBeVisible();
  });

  test("lists all four requirements with their current state", async ({ page }) => {
    await page.goto(TRUST);

    const items = page.getByRole("listitem");
    await expect(items).toHaveCount(4);
    for (const title of [
      "Transparent Review Practices",
      "Payment & Checkout Availability",
    ]) {
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    }
  });

  // Only the review-practices pillar has a real ratio. Drawing a bar on the other three would
  // invent a gradient for something that is simply met or not.
  test("draws a progress bar on the one requirement that has a real ratio", async ({ page }) => {
    await page.goto(TRUST);

    const bars = page.getByRole("progressbar");
    await expect(bars).toHaveCount(1);
    await expect(bars).toHaveAttribute("aria-label", /Transparent review practices/i);
  });

  test("offers a recheck", async ({ page }) => {
    await page.goto(TRUST);

    await expect(page.getByRole("button", { name: "Recheck now" })).toBeEnabled();
  });

  // The only control on the page, so it is on its own and last.
  test("the one real control is the storefront pause, and it says what it does not change", async ({ page }) => {
    await page.goto(TRUST);

    const pause = page.getByRole("checkbox", { name: /Hide the trust badge/ });
    await expect(pause).not.toBeChecked();
    await expect(page.getByText(/keep being measured while this is on/)).toBeVisible();
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(TRUST);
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
      await page.goto(TRUST);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }
});

test.describe("Review rewards", () => {
  test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REWARDS);

    await expect(page.locator("s-page")).toHaveText(/Review rewards/);
    expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
    await page.goto("/?screen=settings-rewards");

    await expect(page.locator("s-page")).toHaveCount(0);
  });

  // Built from the same two fields the form will post, so it cannot describe a reward the
  // server would not create.
  test.describe("the sentence describing what a customer gets", () => {
    test("reads from the stored reward and its conditions", async ({ page }) => {
      await page.goto(REWARDS);

      await expect(page.getByText(/10% off their next order, once their review is approved and they have bought the product\./)).toBeVisible();
    });

    test("follows the fields as they are edited", async ({ page }) => {
      await page.goto(REWARDS);

      await page.getByRole("spinbutton", { name: "Percentage" }).fill("25");
      await expect(page.getByText(/25% off their next order/)).toBeVisible();

      await page.getByRole("checkbox", { name: /includes a photo/ }).click();
      await expect(page.getByText(/bought the product and added a photo/)).toBeVisible();
    });

    test("changes unit with the discount type", async ({ page }) => {
      await page.goto(REWARDS);

      await page.getByRole("combobox", { name: "Discount type" }).selectOption("fixed_amount");
      await expect(page.getByText(/off their next order, in your store's currency/)).toBeVisible();
      await expect(page.getByRole("spinbutton", { name: "Amount" })).toBeVisible();
    });
  });

  // A merchant hunting for a minimum-rating condition deserves the real reason, not silence.
  test("explains why there is no minimum-rating condition", async ({ page }) => {
    await page.goto(REWARDS);

    await expect(page.getByText("There is no minimum-rating condition, on purpose")).toBeVisible();
    await expect(page.getByText(/FTC/)).toBeVisible();
  });

  test("turning rewards off hides the configuration, and says why it is hidden", async ({ page }) => {
    await page.goto(REWARDS_OFF);

    await expect(page.getByRole("checkbox", { name: /Reward customers for leaving a review/ })).not.toBeChecked();
    await expect(page.getByRole("combobox", { name: "Discount type" })).toHaveCount(0);
    await expect(page.getByText("Turn this on to set the reward and who earns it.")).toBeVisible();
  });

  test("reports the real activity counts", async ({ page }) => {
    await page.goto(REWARDS);

    await expect(page.getByRole("group", { name: "Codes issued: 42" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Failed: 2" })).toBeVisible();
    // A review that did not meet the conditions is a normal outcome, and the label says so
    // rather than leaving it to be inferred from a withheld colour.
    await expect(page.getByRole("group", { name: "Did not meet the conditions: 17" })).toBeVisible();
    await expect(page.getByText("Didn't meet the conditions")).toBeVisible();
  });

  test("still reports activity when rewards are off", async ({ page }) => {
    await page.goto(REWARDS_OFF);

    await expect(page.getByRole("group", { name: "Codes issued: 0" })).toBeVisible();
  });

  test("links to the email that carries the code", async ({ page }) => {
    await page.goto(REWARDS);

    await expect(page.getByRole("link", { name: "Edit that email" })).toHaveAttribute(
      "href",
      "/app/email-studio?type=reward",
    );
  });

  // Found in the real admin: with rewards off, the page showed a card holding only a
  // disabled Save. The row now appears only once there is something to save.
  test("Save appears only once something has changed, and Discard puts it back", async ({ page }) => {
    await page.goto(REWARDS);

    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toHaveCount(0);

    const amount = page.getByRole("spinbutton", { name: "Percentage" });
    await amount.fill("30");
    await expect(save).toBeEnabled();

    await page.getByRole("button", { name: "Discard" }).click();
    await expect(amount).toHaveValue("10");
    await expect(save).toHaveCount(0);
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REWARDS);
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
      await page.goto(REWARDS);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }
});
