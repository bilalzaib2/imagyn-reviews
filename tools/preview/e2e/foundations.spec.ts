import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

test.describe("design foundations sheet", () => {
  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.goto("/?screen=foundations");

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node${violation.nodes.length === 1 ? "" : "s"})`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });

  // Showcase artwork is drawn on a fixed 320x240 stage and scaled. These capture all ten at
  // the two tightest catalog widths so a clipped word or an overflowing chip is something a
  // reviewer sees in a file, not something a merchant finds.
  for (const width of [280, 358]) {
    test(`captures every widget artwork at ${width}px`, async ({ page }, testInfo) => {
      const problems = collectProblems(page);
      await page.goto("/?screen=foundations");

      const cards = page.locator(`#artwork-${width} figure`);
      await expect(cards).toHaveCount(10);

      // The whole set on one sheet, for comparing the ten against each other.
      await page.locator(`#artwork-${width}`).screenshot({ path: testInfo.outputPath(`artwork-${width}-all.png`) });

      for (let index = 0; index < 10; index += 1) {
        const card = cards.nth(index);
        const name = (await card.locator("figcaption span").first().innerText()).toLowerCase().replace(/[^a-z0-9]+/g, "-");
        await card.scrollIntoViewIfNeeded();
        await card.screenshot({ path: testInfo.outputPath(`artwork-${width}-${name}.png`) });

        // Decorative, so hidden from assistive technology; the caption carries the meaning.
        await expect(card.locator("svg").first()).toHaveAttribute("aria-hidden", "true");
      }

      expect(problems, problems.join("\n")).toEqual([]);
    });
  }
});
