import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Publishing & moderation. This is also the first rebuilt screen built
// out of Polaris's own form controls (s-switch, s-checkbox, s-select, s-text-area,
// s-email-field), so several of these check that those controls are genuinely bound to React
// state — a web component whose `checked` was written as an attribute instead of a property
// renders correctly on arrival and then ignores every change. They are: React 19 assigns a
// prop as a property when the custom element declares one, and all of these do.
//
// Note that s-switch exposes role=checkbox, not role=switch: its shadow root is a native
// <input type="checkbox">. That is Polaris's own markup, so the queries below follow it.
const MODERATION = "/?screen=settings-moderation-next";
const RULES_OFF = "/?screen=settings-moderation-next-off";

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(MODERATION);

  await expect(page.locator("s-page")).toHaveText(/Publishing & moderation/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=settings-moderation");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test("offers a way back to Settings", async ({ page }) => {
  await page.goto(MODERATION);

  await expect(page.getByRole("link", { name: /Settings/ })).toHaveAttribute("href", /\/app\/settings/);
});

test.describe("the controls are bound to state, not just rendered", () => {
  test("every persisted value arrives selected", async ({ page }) => {
    await page.goto(MODERATION);

    await expect(page.getByRole("checkbox", { name: /Publish some reviews automatically/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Contains a link/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Only from verified buyers/ })).not.toBeChecked();
    await expect(page.getByRole("combobox", { name: /Publish automatically when a review is rated/ })).toHaveValue("4");
    await expect(page.getByRole("textbox", { name: /Contains one of these words/ })).toHaveValue("competitor\nscam");
  });

  // The thing a web-component form screen gets silently wrong: React writes `checked` as an
  // attribute, the element reads only the property, and the control stops responding after
  // first paint. Toggling and reading it back is the only way to know.
  test("a toggle sticks, and shows the dependent controls", async ({ page }) => {
    await page.goto(RULES_OFF);

    const toggle = page.getByRole("checkbox", { name: /Publish some reviews automatically/ });
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole("combobox", { name: /Publish automatically when a review is rated/ })).toHaveCount(0);

    await toggle.click();

    await expect(toggle).toBeChecked();
    await expect(page.getByRole("combobox", { name: /Publish automatically when a review is rated/ })).toBeVisible();
  });

  test("a select sticks", async ({ page }) => {
    await page.goto(MODERATION);

    const select = page.getByRole("combobox", { name: /Publish automatically when a review is rated/ });
    await select.selectOption("5");
    await expect(select).toHaveValue("5");
  });

  test("typing in a field sticks", async ({ page }) => {
    await page.goto(MODERATION);

    const field = page.getByRole("textbox", { name: /Contains one of these words/ });
    await field.fill("knockoff");
    await expect(field).toHaveValue("knockoff");
  });
});

// The fact the legacy screen never stated: evaluateReview returns autoApprove: false for a
// store with the rules off, so nothing publishes itself. The switch read like an optional extra
// rather than a choice between two policies.
test.describe("what happens with the rules off", () => {
  test("says every review waits for approval", async ({ page }) => {
    await page.goto(RULES_OFF);

    await expect(page.getByText("Every new review waits in your moderation queue until you approve it.")).toBeVisible();
  });

  test("hides the rules that only apply when it is on", async ({ page }) => {
    await page.goto(RULES_OFF);

    await expect(page.getByText("Always hold a review that…")).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /Contains a link/ })).toHaveCount(0);
  });

  // New-review notification is useful either way, so it is not nested under the switch.
  test("still offers the new-review notification", async ({ page }) => {
    await page.goto(RULES_OFF);

    await expect(page.getByRole("checkbox", { name: /Email me every new review/ })).toBeChecked();
  });
});

test.describe("dependent fields appear only when they are needed", () => {
  test("the hold-notification address appears with the checkbox", async ({ page }) => {
    await page.goto(MODERATION);

    const email = page.getByRole("textbox", { name: "Send it to" }).first();
    await expect(email).toHaveValue("owner@verveoutdoor.com");

    await page.getByRole("checkbox", { name: "Email me", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Send it to" })).toHaveCount(1);
  });
});

test.describe("saving", () => {
  test("one Save for the whole screen, not one per section", async ({ page }) => {
    await page.goto(MODERATION);
    await page.getByRole("checkbox", { name: /Only from verified buyers/ }).click();

    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(1);
  });

  // The save row appears only once something has changed. A card holding nothing but a
  // disabled Save read as an empty box in the real admin; the App Bridge save bar is the
  // primary save, and this row its in-page twin.
  test("Save appears only once something has changed, and Discard puts it back", async ({ page }) => {
    await page.goto(MODERATION);

    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);

    const verified = page.getByRole("checkbox", { name: /Only from verified buyers/ });
    await verified.click();

    await expect(save).toBeEnabled();
    await expect(page.getByRole("status")).toHaveText("You have unsaved changes.");

    await page.getByRole("button", { name: "Discard" }).click();
    await expect(verified).not.toBeChecked();
    await expect(save).toHaveCount(0);
  });
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(MODERATION);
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
  await page.goto(MODERATION);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});

// Found in the real admin: the placeholder was two bare words in list form, and an empty field
// looked like one already holding "refund" and "counterfeit".
test("an empty banned-words field does not look like a saved list", async ({ page }) => {
  await page.goto("/?screen=settings-moderation-next");

  const field = page.getByRole("textbox", { name: /Contains one of these words/ });
  await expect(field).toHaveAttribute("placeholder", /^For example/);
});

// Who may write a storefront review (Store.webReviewPolicy), added 2026-12-12.
test.describe("storefront reviews", () => {
  test("the policy select sticks and says what the choice does", async ({ page }) => {
    await page.goto(MODERATION);

    const policy = page.getByRole("combobox", { name: /Who can write a review on your storefront/ });
    await expect(policy).toHaveValue("everyone");
    await expect(page.getByRole("checkbox", { name: /Email reviewers a link to confirm their review/ })).toBeVisible();

    await policy.selectOption("confirmed_buyers");
    await expect(policy).toHaveValue("confirmed_buyers");
    await expect(page.getByText(/An email is required\. The review waits unpublished/)).toBeVisible();
    // Confirmation is always on under this policy, so its switch is not offered.
    await expect(page.getByRole("checkbox", { name: /Email reviewers a link/ })).toHaveCount(0);

    await policy.selectOption("off");
    await expect(page.getByText(/The write-a-review form is hidden/)).toBeVisible();
  });
});
