import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The public sign-in page at app.imagyn.co. The harness mounts the real route component, so
// this guards what a visitor sees and what the form submits. The loader's redirect rule (shop,
// host, embedded, id_token -> /app) runs on the server and is outside the harness; it was
// checked against a locally built server before release (docs/website-redesign/HANDOVER.md).
test.describe("public entry page", () => {
  test("keeps the sign-in form contract", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/?screen=entry");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Turn customer feedback into proof.");

    // /auth/login reads exactly this field from exactly this action. Renaming either breaks
    // merchant sign-in without any other test noticing.
    const form = page.locator('form[action="/auth/login"][method="post"]');
    await expect(form).toHaveCount(1);
    await expect(form.locator('input[name="shop"]')).toBeVisible();
    await expect(form.getByRole("button", { name: "Log in" })).toBeVisible();

    expect(problems).toEqual([]);
  });

  test("links out to the App Store and the website", async ({ page }) => {
    await page.goto("/?screen=entry");
    await expect(page.locator('a[href="https://apps.shopify.com/imagyn-reviews"]')).toHaveCount(1);
    await expect(page.locator('a[href="https://reviews.imagyn.co"]')).toHaveCount(1);
    for (const path of ["/widgets", "/pricing", "/support", "/privacy", "/terms"]) {
      await expect(page.locator(`a[href="https://reviews.imagyn.co${path}"]`).first()).toBeVisible();
    }
  });

  test("loads the real logo and typeface", async ({ page }) => {
    await page.goto("/?screen=entry");
    await page.waitForLoadState("networkidle");
    const logoWidth = await page.locator('img[alt="Imagyn Reviews"]').evaluate((image: HTMLImageElement) => image.naturalWidth);
    expect(logoWidth).toBeGreaterThan(0);
    const geist = await page.evaluate(() => [...document.fonts].some((font) => font.family.includes("Geist") && font.status === "loaded"));
    expect(geist).toBe(true);
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.goto("/?screen=entry");
    // The column fades in on load; scanning mid-fade measures half-transparent text.
    await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help}`);
    expect(blocking, blocking.join("\n")).toEqual([]);
  });

  test("fits 390px without a horizontal page scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?screen=entry");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
