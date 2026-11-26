import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of the Review Carousel editor.
//
// Most of this is about the preview, because the preview is the reason for the rebuild: the
// editor that shipped previewed itself with a second renderer in a different language, and the
// drift was already there — it drew no product row at all. These tests reach INSIDE the iframe
// and assert that what the storefront's own stylesheet renders responds to the controls.
const CAROUSEL = "/?screen=carousel-customize-next";
const COMPACT = "/?screen=carousel-customize-next-compact";

/** The preview document, which is a separate route loaded in an iframe. */
const frameOf = (page: import("@playwright/test").Page) => page.frameLocator('iframe[title="Review Carousel preview"]');

/** Opens one control group. Only "Layout and behaviour" is open on arrival. */
async function openGroup(page: import("@playwright/test").Page, label: string) {
  // Matched on the summary's own title, exactly: "Review photos" is also a substring of the
  // content group's "Review photos and video" switch, so a loose match opened the wrong group.
  const group = page.locator("details").filter({
    has: page.locator("summary").getByText(label, { exact: true }),
  });
  if (await group.evaluate((node) => (node as HTMLDetailsElement).open)) return;
  await group.locator("summary").click();
}

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(CAROUSEL);

  await expect(page.locator("s-page")).toHaveText(/Review Carousel/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the editor that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=carousel-customize");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test("offers a way back to Widgets", async ({ page }) => {
  await page.goto(CAROUSEL);

  await expect(page.getByRole("link", { name: /Widgets/ })).toHaveAttribute("href", /\/app\/widgets/);
});

test.describe("the preview is the storefront's own rendering", () => {
  test("renders real slides from the storefront's own classes", async ({ page }) => {
    await page.goto(CAROUSEL);

    const frame = frameOf(page);
    await expect(frame.locator(".imagyn-carousel__slide").first()).toBeVisible();
    await expect(frame.locator(".imagyn-carousel__slide")).toHaveCount(5);
    await expect(frame.locator(".imagyn-review-card__title").first()).toContainText("Exactly what I hoped for");
  });

  // The whole fix: the inline style the frame receives is the string
  // carouselSettings.shared.ts hands the storefront, so a slider changes the same custom
  // property on both.
  test("the widget carries the same custom properties the storefront gets", async ({ page }) => {
    await page.goto(CAROUSEL);

    const carousel = frameOf(page).locator(".imagyn-carousel");
    await expect(carousel).toBeVisible();

    const style = await carousel.getAttribute("style");
    expect(style).toContain("--imagyn-carousel-cards-desktop");
    expect(style).toContain("--imagyn-carousel-card-radius");
  });

  test("moving a slider moves the real custom property", async ({ page }) => {
    await page.goto(CAROUSEL);

    const carousel = frameOf(page).locator(".imagyn-carousel");
    await expect(carousel).toBeVisible();

    await openGroup(page, "The card itself");
    const radius = page.locator("#carousel-cardRadius");
    await radius.fill("24");

    await expect
      .poll(async () => (await carousel.getAttribute("style")) ?? "")
      .toContain("--imagyn-carousel-card-radius:24px");
  });

  // Structural choices CSS variables cannot express. Same seven attributes, same names, as
  // review-carousel.js's applyStructuralSettings.
  test("structural choices arrive as the storefront's own data attributes", async ({ page }) => {
    await page.goto(CAROUSEL);

    const carousel = frameOf(page).locator(".imagyn-carousel");
    await expect(carousel).toHaveAttribute("data-imagyn-image-position", "above");
    await expect(carousel).toHaveAttribute("data-imagyn-text-display", "truncate");

    await openGroup(page, "Review photos");
    await page.getByRole("combobox", { name: "Where it sits" }).selectOption("left");
    await expect(carousel).toHaveAttribute("data-imagyn-image-position", "left");
  });

  test("turning a content switch off removes that element from the card", async ({ page }) => {
    await page.goto(CAROUSEL);

    const frame = frameOf(page);
    await expect(frame.locator(".imagyn-review-card__title").first()).toBeVisible();

    await openGroup(page, "What each card shows");
    await page.getByRole("checkbox", { name: "Review title" }).click();

    await expect(frame.locator(".imagyn-review-card__title")).toHaveCount(0);
    // And the rest of the card is still there, so this is a removal and not a blank frame.
    await expect(frame.locator(".imagyn-review-card__body").first()).toBeVisible();
  });

  // The row the legacy preview never drew, and that a storefront bug was hiding. The fix is
  // in review-carousel.js's mergeCarouselSettings; this is the preview half of it.
  test("the product row follows its own switch", async ({ page }) => {
    await page.goto(CAROUSEL);

    const frame = frameOf(page);
    await expect(frame.locator(".imagyn-carousel__product-name").first()).toBeVisible();

    await openGroup(page, "What each card shows");
    await page.getByRole("checkbox", { name: "Product name" }).click();
    await expect(frame.locator(".imagyn-carousel__product")).toHaveCount(0);
  });

  test("says what it does not simulate", async ({ page }) => {
    await page.goto(CAROUSEL);

    await expect(page.getByText(/Autoplay, swipe and the arrows/)).toBeVisible();
  });

  test("names the reviews it is previewing with", async ({ page }) => {
    await page.goto(CAROUSEL);

    await expect(frameOf(page).locator("#note")).toContainText("Sample reviews");
  });
});

test.describe("preview width", () => {
  test("offers three widths and reports the real one", async ({ page }) => {
    await page.goto(CAROUSEL);

    const group = page.getByRole("group", { name: "Preview width" });
    await expect(group.getByRole("button", { name: "Desktop" })).toHaveAttribute("aria-pressed", "true");

    await group.getByRole("button", { name: "Phone" }).click();
    await expect(group.getByRole("button", { name: "Phone" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/390px/)).toBeVisible();
  });

  // Scaling rather than reflowing: a preview that squeezed 980px of cards into 600px would be
  // showing a layout the storefront never produces.
  test("the frame keeps its true width and is scaled, not reflowed", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 1000 });
    await page.goto(CAROUSEL);

    const frame = page.locator('iframe[title="Review Carousel preview"]');
    await expect(frame).toHaveAttribute("style", /width:\s*980px/);
    await expect(frame).toHaveAttribute("style", /scale\(/);
  });
});

test.describe("controls", () => {
  test("groups them, with one open on arrival", async ({ page }) => {
    await page.goto(CAROUSEL);

    const groups = page.locator("details");
    await expect(groups).toHaveCount(6);
    await expect(page.locator("details[open]")).toHaveCount(1);
  });

  // A control only means something in a particular state. It is hidden otherwise — but still
  // reachable, because the merchant turns the thing it depends on back on.
  test("hides a control whose setting has no effect yet, and brings it back", async ({ page }) => {
    await page.goto(CAROUSEL);

    await expect(page.getByRole("combobox", { name: "Arrow position" })).toBeVisible();
    await page.getByRole("checkbox", { name: "Navigation arrows" }).click();
    await expect(page.getByRole("combobox", { name: "Arrow position" })).toHaveCount(0);

    await page.getByRole("checkbox", { name: "Navigation arrows" }).click();
    await expect(page.getByRole("combobox", { name: "Arrow position" })).toBeVisible();
  });

  // A slider's bounds come from CAROUSEL_LIMITS, which is what the server clamps against, so
  // it can never offer a value the save would silently change.
  test("a slider cannot offer a value the server would clamp", async ({ page }) => {
    await page.goto(CAROUSEL);

    const cards = page.getByLabel("Cards on a desktop");
    await expect(cards).toHaveAttribute("min", "1");
    await expect(cards).toHaveAttribute("max", "6");
  });

  test("a preset sets every value at once", async ({ page }) => {
    await page.goto(CAROUSEL);

    const gap = page.locator("#carousel-cardGap");
    const before = await gap.inputValue();

    await page.getByRole("button", { name: /Compact/ }).click();
    await expect.poll(async () => gap.inputValue()).not.toBe(before);
  });

  test("a stored preset arrives applied", async ({ page }) => {
    await page.goto(COMPACT);

    // The Compact preset turns images off, so the image controls inside that group are gone.
    await openGroup(page, "Review photos");
    await expect(page.getByRole("combobox", { name: "Where it sits" })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "When to show one" })).toHaveValue("never");
  });
});

test.describe("saving", () => {
  test("Save waits for a change, and Discard puts it back", async ({ page }) => {
    await page.goto(CAROUSEL);

    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();

    await openGroup(page, "The card itself");
    const padding = page.locator("#carousel-cardPadding");
    await padding.fill("30");
    await expect(save).toBeEnabled();

    await page.getByRole("button", { name: "Discard" }).click();
    await expect(save).toBeDisabled();
  });

  test("offers a way back to the defaults", async ({ page }) => {
    await page.goto(CAROUSEL);

    await expect(page.getByRole("button", { name: "Back to the defaults" })).toBeEnabled();
  });
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(CAROUSEL);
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
  await page.goto(CAROUSEL);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    // The preview frame is the storefront's own markup, reviewed on its own terms by the
    // storefront suite. What is under test here is the editor around it.
    .exclude('iframe[title="Review Carousel preview"]')
    .analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});

// Found in the real admin: a video-only review drew a broken image with its alt text, because
// the preview passed the first PHOTO's URL — "" for a review with none — as the video's source.
test("a video with no thumbnail is a play tile, never a broken image", async ({ page }) => {
  await page.goto(CAROUSEL);
  const frame = frameOf(page);

  const slide = frame.locator('.imagyn-carousel__slide[data-review-id="p5"]');
  await expect(slide).toBeAttached();
  await expect(slide.getByRole("img", { name: /^Video from Video QA Tester's review/ })).toBeAttached();
  await expect(slide.locator(".imagyn-carousel__media-play")).toBeAttached();

  // No <img> anywhere in the frame with an empty or missing source.
  const emptySources = await frame
    .locator("img")
    .evaluateAll((images) => images.filter((image) => !(image as HTMLImageElement).getAttribute("src")).length);
  expect(emptySources).toBe(0);
});
