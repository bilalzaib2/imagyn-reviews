import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { collectProblems } from "./support";

// Widgets → Product Reviews → Customize. The editor's controls, and that the preview beside them
// is the storefront's own script following the draft: settings change what the frame renders,
// with the store's reviews, samples, or none.

const EDITOR = "/?screen=widgets-product-reviews";
const frame = (page: Page) => page.frameLocator('iframe[title="Product Reviews preview"]');

async function open(page: Page, url = EDITOR) {
  await page.goto(url);
  await expect(page.locator("s-page")).toHaveAttribute("heading", "Product Reviews");
  await expect(frame(page).locator(".imagyn-review-card").first()).toBeVisible();
}

test("renders its settings and previews the store's own reviews", async ({ page }) => {
  const problems = collectProblems(page);
  await open(page);

  for (const group of ["Layout", "Header", "Customer photos", "Review cards", "Sorting and paging", "Appearance", "Theme editor"]) {
    await expect(page.locator("summary").filter({ hasText: group })).toBeVisible();
  }
  await expect(frame(page).locator(".imagyn-review-card__name").first()).toHaveText("Amelia Reyes");
  await expect(frame(page).locator(".imagyn-media-gallery")).toBeVisible();
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the preview follows each change at once", async ({ page }) => {
  await open(page);

  await page.getByRole("checkbox", { name: /Show the rating breakdown/ }).click();
  await expect(frame(page).locator("[data-target-fill]")).toHaveCount(0);

  await page.getByRole("textbox", { name: "Section heading" }).fill("What customers say");
  await expect(frame(page).locator(".imagyn-ratings-section__heading")).toHaveText("What customers say");

  await page.locator("summary").filter({ hasText: "Review cards" }).click();
  await page.getByRole("checkbox", { name: /Show the reviewer's initials/ }).click();
  await expect(frame(page).locator(".imagyn-review-card__avatar").first()).toHaveText("AR");

  await expect(page.locator("s-button").filter({ hasText: "Save" }).first()).not.toHaveAttribute("disabled", "");
});

test("gallery options show only while the gallery is on", async ({ page }) => {
  await open(page);
  await page.locator("summary").filter({ hasText: "Customer photos" }).click();
  await expect(page.getByRole("combobox", { name: "Shape" })).toBeVisible();

  await page.getByRole("combobox", { name: "Shape" }).selectOption("portrait");
  await expect(frame(page).locator(".imagyn-media-gallery--aspect-portrait")).toBeVisible();

  await page.getByRole("checkbox", { name: /Show customer photos and videos/ }).click();
  await expect(page.getByRole("combobox", { name: "Shape" })).toHaveCount(0);
  await expect(frame(page).locator(".imagyn-media-gallery")).toHaveCount(0);
});

test("previews samples, or a product with no reviews, on request", async ({ page }) => {
  await open(page);
  const source = page.getByRole("combobox", { name: "Preview with" });

  await source.selectOption("sample");
  await expect(frame(page).locator(".imagyn-review-card__name").first()).toHaveText("Amelia R.");

  await source.selectOption("empty");
  await expect(frame(page).locator(".imagyn-review-card")).toHaveCount(0);
  await expect(frame(page).getByText("No reviews yet — be the first to share your experience.")).toBeVisible();
});

test("on Free, a Pro layout is explained and the preview shows what shoppers see", async ({ page }) => {
  await page.goto("/?screen=widgets-product-reviews-free");
  await expect(frame(page).locator(".imagyn-review-card").first()).toBeVisible();
  // No published reviews yet: samples, said plainly.
  await expect(page.getByRole("combobox", { name: "Preview with" })).toHaveValue("sample");

  await page.getByRole("combobox", { name: "Layout" }).selectOption("grid");
  await expect(page.locator("s-banner").filter({ hasText: "Cards and carousel are part of Pro" })).toBeVisible();
  await expect(frame(page).locator(".imagyn-reviews--layout-list")).toBeVisible();
});

for (const width of [1280, 768, 390]) {
  test(`fits ${width}px without horizontal scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
  });
}

test("has no serious or critical accessibility violations", async ({ page }) => {
  await open(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);
  expect(blocking, blocking.join("\n")).toEqual([]);
});
