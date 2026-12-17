import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Brand & appearance. Like the carousel editor, several of these reach
// inside the preview frame: the preview is the storefront's own stylesheet and appearance
// script, so a colour changed here has to land as the storefront's own custom property there.
const BRAND = "/?screen=appearance-next";
const FREE = "/?screen=appearance-next-free";

const frameOf = (page: import("@playwright/test").Page) => page.frameLocator('iframe[title="Brand preview"]');

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(BRAND);

  await expect(page.locator("s-page")).toHaveText(/Brand & appearance/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=appearance");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test.describe("the preview is driven by the storefront's own appearance script", () => {
  test("loads the real preview fixtures", async ({ page }) => {
    await page.goto(BRAND);

    await expect(frameOf(page).locator("[data-imagyn-preview-surfaces]").first()).toBeAttached();
  });

  test("a changed accent lands as the storefront's own star colour", async ({ page }) => {
    await page.goto(BRAND);

    await page.locator("#brand-star").fill("#c23b2b");

    const body = frameOf(page).locator("body");
    await expect
      .poll(async () =>
        body.evaluate(() => {
          const root = document.querySelector(".imagyn-preview-block") ?? document.documentElement;
          const owner = root.closest("[style*='--imagyn-color-star']") ?? document.documentElement;
          return (
            getComputedStyle(owner as HTMLElement).getPropertyValue("--imagyn-color-star").trim() ||
            document.documentElement.style.getPropertyValue("--imagyn-color-star").trim()
          );
        }),
      )
      .toMatch(/c23b2b|194,\s*59,\s*43/i);
  });

  // Showing one widget, the preview scope narrows to that widget's fixtures, and the tokens are
  // its override resolved over the brand — the old preview sent the global draft regardless.
  test("switching the scope to one widget narrows the frame to that widget", async ({ page }) => {
    await page.goto(BRAND);

    await page.getByRole("combobox", { name: "Widget" }).selectOption("trust_badge");
    await expect(
      page.getByRole("group", { name: "What the preview shows" }).getByRole("button", { name: "Trust Badge" }),
    ).toHaveAttribute("aria-pressed", "true");

    await expect
      .poll(async () => frameOf(page).locator("body").getAttribute("data-imagyn-preview-scope"))
      .toBe("trust_badge");
  });
});

test.describe("looks", () => {
  test("offers the themes and the widget styles, with no 'Soon' tags", async ({ page }) => {
    await page.goto(BRAND);

    for (const name of ["Amber", "Ink", "Midnight", "Forest", "Rose"]) {
      await expect(page.getByRole("button", { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    await expect(page.getByText(/^Soon$|Coming to Pro/)).toHaveCount(0);
  });

  test("choosing one marks it, and opens the save bar's worth of changes", async ({ page }) => {
    await page.goto(BRAND);

    const forest = page.getByRole("button", { name: /^Forest/ });
    await forest.click();
    await expect(forest).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Apply everywhere" })).toBeEnabled();
  });
});

test.describe("colour", () => {
  // null means "inherit the theme's text colour" — the default. A blank text field did not say
  // that; a checkbox does.
  test("text colour defaults to the theme's, and can be fixed", async ({ page }) => {
    await page.goto(BRAND);

    const inherit = page.getByRole("checkbox", { name: "Use my theme's text colour" });
    await expect(inherit).toBeChecked();
    await expect(page.locator("#brand-text")).toHaveCount(0);

    await inherit.click();
    await expect(page.locator("#brand-text")).toBeVisible();
  });

  test("warns, from the merchant's own colours, when the stars will not read", async ({ page }) => {
    await page.goto(BRAND);

    await page.locator("#brand-star").fill("#ffffff");
    await expect(page.getByText("Some of these colours will be hard to read")).toBeVisible();
  });
});

test("only a boxed card offers a background, border and shadow", async ({ page }) => {
  await page.goto(BRAND);

  await expect(page.locator("#brand-surface")).toHaveCount(0);
  await page.getByRole("combobox", { name: "How reviews are separated" }).selectOption("boxed");
  await expect(page.locator("#brand-surface")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Shadow" })).toBeVisible();
});

test("the logo can be uploaded or linked, with the format stated", async ({ page }) => {
  await page.goto(BRAND);

  await expect(page.getByText("Upload a logo")).toBeVisible();
  await expect(page.getByText(/JPEG, PNG or WebP, under 1MB/)).toBeVisible();
  await page.getByText("Or link to an image you already host").click();
  await expect(page.getByRole("textbox", { name: "Logo URL" })).toBeVisible();
});

test.describe("Pro", () => {
  // The Free prompt that shipped promised to pull the merchant's colour and logo "straight from
  // Shopify's own Brand settings". There is no such API and the action never did it.
  test("a Free store is told what Pro actually adds, and nothing it does not", async ({ page }) => {
    await page.goto(FREE);

    await expect(page.getByText("Pro adds four things here")).toBeVisible();
    await expect(page.getByText(/Shopify's own Brand settings/)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "See plans" })).toHaveAttribute("href", /\/app\/billing/);
    await expect(page.getByRole("button", { name: "Suggest one" })).toHaveCount(0);
  });

  test("Powered by Imagyn Reviews: Free keeps it on and is pointed at Pro", async ({ page }) => {
    await page.goto(FREE);
    const section = page.getByRole("region", { name: "Powered by Imagyn Reviews" });
    const box = section.getByRole("checkbox", { name: "Show “Powered by Imagyn Reviews” on my storefront" });

    await expect(box).toBeChecked();
    await expect(box).toBeDisabled();
    await expect(section.getByRole("link", { name: "Compare plans" })).toHaveAttribute("href", /\/app\/billing/);
  });

  test("Powered by Imagyn Reviews: Pro switches it off at once, without the save bar", async ({ page }) => {
    await page.goto(BRAND);
    const section = page.getByRole("region", { name: "Powered by Imagyn Reviews" });
    const box = section.getByRole("checkbox", { name: "Show “Powered by Imagyn Reviews” on my storefront" });

    await box.click();
    await expect(box).not.toBeChecked();
    // Saved by its own action, not held as an unsaved brand change.
    await expect(page.getByText("Unsaved changes")).toHaveCount(0);
    await expect(section.getByRole("link", { name: "Compare plans" })).toHaveCount(0);
  });

  test("a Pro store sees its saved themes and which one is in use", async ({ page }) => {
    await page.goto(BRAND);

    await expect(page.getByText("Holiday")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Everyday" })).toContainText("In use");
    await expect(page.getByRole("button", { name: "Switch to it" })).toHaveCount(1);
  });

  test("a Pro store can ask for a suggestion and re-copy its brand into emails", async ({ page }) => {
    await page.goto(BRAND);

    await expect(page.getByRole("button", { name: "Suggest one" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Copy into emails again" })).toBeEnabled();
  });
});

test.describe("one widget's own look", () => {
  test("says which widgets have one", async ({ page }) => {
    await page.goto(BRAND);

    await expect(page.getByRole("option", { name: /Trust Badge — has its own look/ })).toBeAttached();
  });

  test("saving needs a change, and following the brand again asks first", async ({ page }) => {
    await page.goto(BRAND);

    await expect(page.getByRole("button", { name: /^Save for / })).toBeDisabled();

    await page.getByRole("combobox", { name: "Widget" }).selectOption("trust_badge");
    await page.getByRole("button", { name: "Follow my brand again" }).click();

    const modal = page.locator("#appearance-reset-modal");
    await expect(modal).toContainText("removes only Trust Badge's own look");
  });
});

test("resetting the whole brand asks first, and says what it does not touch", async ({ page }) => {
  await page.goto(BRAND);
  await page.getByRole("button", { name: "Reset to the default look" }).click();

  const modal = page.locator("#appearance-reset-modal");
  await expect(modal).toContainText("happens straight away");
  await expect(modal).toContainText("Widgets with their own look keep it");
});

test("Apply waits for a change, and Discard puts it back", async ({ page }) => {
  await page.goto(BRAND);

  const apply = page.getByRole("button", { name: "Apply everywhere" });
  await expect(apply).toBeDisabled();

  await page.locator("#brand-radius").fill("20");
  await expect(apply).toBeEnabled();

  await page.getByRole("button", { name: "Discard" }).click();
  await expect(apply).toBeDisabled();
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(BRAND);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }
});

test("has no serious or critical accessibility violations", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto(BRAND);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    // The frame is storefront markup over sample data, reviewed by the storefront suite.
    .exclude('iframe[title="Brand preview"]')
    .analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
