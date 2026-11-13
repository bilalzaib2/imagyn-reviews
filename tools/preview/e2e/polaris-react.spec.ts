import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// @shopify/polaris 13 declares React 18 as its peer and is run here on React 19 through a
// package.json override. Mounting is not enough evidence for that: Polaris's overlays —
// popovers, modals — are where it leans on transition and portal internals, and they only
// execute when opened. These open them.
test.describe("Polaris React overlays on React 19", () => {
  test("a popover opens from the Reviews 'More' menu and lists its actions", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/?screen=reviews");

    await page.getByRole("button", { name: "More" }).click();
    await expect(page.locator(".Polaris-Popover")).toBeVisible();
    await expect(page.getByRole("button", { name: "Import reviews" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Export reviews" })).toBeVisible();

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("a modal opens from that menu and closes on Escape", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/?screen=reviews");

    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Import reviews" }).click();

    const dialog = page.locator(".Polaris-Modal-Dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("a Polaris text field accepts typing on the Reviews search", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/?screen=reviews");

    const search = page.getByPlaceholder(/search reviews/i);
    await search.fill("delivery");
    await expect(search).toHaveValue("delivery");

    expect(problems, problems.join("\n")).toEqual([]);
  });
});
