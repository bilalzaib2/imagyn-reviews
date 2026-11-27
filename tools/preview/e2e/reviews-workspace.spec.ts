import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 2 rebuild of the reviews workspace. Almost nothing here is visible to the unit
// suite: Polaris elements only become real once their script upgrades them, the split layout
// is a media query, and both modals are custom elements opened imperatively.
const REVIEWS = "/?screen=reviews-next";

/** Shopify's own embedded breakpoints, plus the width the split layout turns on at. */
const VIEWPORTS = [
  { name: "wide", width: 1440, height: 1000 },
  { name: "split threshold", width: 1200, height: 900 },
  { name: "narrow desktop", width: 1040, height: 900 },
  { name: "tablet", width: 768, height: 900 },
  { name: "phone", width: 390, height: 844 },
];

test.describe("Reviews workspace — redesign", () => {
  test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REVIEWS);

    await expect(page.locator("s-page")).toHaveText(/Reviews/);
    expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
    await expect(page.getByRole("button", { name: "Add review" })).toBeVisible();

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the legacy workspace is still what an unflagged store gets", async ({ page }) => {
    await page.goto("/?screen=reviews");

    await expect(page.locator("s-page")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Reviews" })).toBeVisible();
  });

  test("status filters carry their counts", async ({ page }) => {
    await page.goto(REVIEWS);
    const tabs = page.getByRole("group", { name: "Filter reviews by status" });

    for (const label of ["All", "Pending", "Approved", "Rejected", "Archive"]) {
      await expect(tabs.getByRole("button", { name: new RegExp(`^${label}`) })).toBeVisible();
    }
    // A count is a fact the query returned, including when it is zero — so it is always shown.
    await expect(tabs.getByRole("button", { name: /^Pending/ })).toHaveText(/\d/);
  });

  test("the filters popover offers native controls, not hand-made ones", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REVIEWS);

    await page.getByRole("button", { name: /^Filters/ }).click();
    const popover = page.locator("#reviews-filters-menu");

    for (const label of ["Rating", "Product", "Verified buyers only", "Sort"]) {
      await expect(popover.getByLabel(label, { exact: true })).toBeVisible();
    }

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test.describe("moderation", () => {
    test("selecting rows replaces the count with a bulk bar, in place", async ({ page }) => {
      await page.goto(REVIEWS);

      const results = page.getByText(/Showing \d+–\d+ of/);
      await expect(results).toBeVisible();

      await page.getByRole("checkbox", { name: /^Select the review from/ }).first().check();

      // The bar takes the results row's place rather than appearing above it, so selecting
      // does not push the table down under the merchant's pointer.
      await expect(results).toBeHidden();
      await expect(page.getByText("1 selected")).toBeVisible();
      const bulkBar = page.getByText("1 selected").locator("..");
      await expect(bulkBar.getByRole("button", { name: "Archive" })).toBeVisible();
      await expect(bulkBar.getByRole("button", { name: "Delete" })).toBeVisible();
    });

    test("rejecting asks why, every time, and the reasons are the real ones", async ({ page }) => {
      const problems = collectProblems(page);
      await page.goto(REVIEWS);

      await page.getByRole("checkbox", { name: /^Select the review from/ }).first().check();
      await page.getByRole("button", { name: "Reject", exact: true }).click();

      const modal = page.locator("#reviews-hide-modal");
      await expect(modal).toBeVisible();
      await expect(modal.getByLabel("Reason for hiding")).toBeVisible();
      await expect(modal.getByRole("button", { name: "Hide", exact: true })).toBeVisible();

      await page.keyboard.press("Escape");
      await expect(modal).toBeHidden();
      expect(problems, problems.join("\n")).toEqual([]);
    });

    // Approving needs no justification; a prompt there would only train merchants to dismiss
    // prompts. So the two paths are deliberately asymmetric, and that is worth pinning.
    test("approving does not", async ({ page }) => {
      await page.goto(REVIEWS);

      // The first row is already approved, so pick one that is not.
      await page.getByRole("checkbox", { name: /^Select the review from/ }).nth(1).check();
      await page.getByRole("button", { name: "Approve", exact: true }).click();

      await expect(page.locator("#reviews-hide-modal")).toBeHidden();
    });
  });

  test.describe("detail panel", () => {
    test("opens on a row, shows the record as labelled facts, and closes on Escape", async ({ page }) => {
      const problems = collectProblems(page);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(REVIEWS);

      await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();

      const panel = page.getByRole("complementary", { name: "Review details" });
      await expect(panel).toBeVisible();
      for (const label of ["Customer", "Product", "Received", "Helpful"]) {
        await expect(panel.getByText(label, { exact: true })).toBeVisible();
      }

      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test("docks beside the table on a wide screen and covers it on a narrow one", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(REVIEWS);
      await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();

      const panel = page.getByRole("complementary", { name: "Review details" });
      await expect(panel).toBeVisible();
      expect(await panel.evaluate((el) => getComputedStyle(el).position)).toBe("relative");
      // Docked means no scrim: the table beside it is still usable.
      await expect(page.getByRole("button", { name: "Close review details" })).toBeHidden();

      await page.setViewportSize({ width: 1040, height: 900 });
      await expect(page.getByRole("button", { name: "Close review details" })).toBeVisible();
      expect(await panel.evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
    });

    test("only offers the moderation actions that would change something", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(REVIEWS);

      const panel = page.getByRole("complementary", { name: "Review details" });

      // An approved review: no Approve, because it would be a no-op.
      await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();
      await expect(panel.getByRole("button", { name: "Reject" })).toBeVisible();
      await expect(panel.getByRole("button", { name: "Approve" })).toHaveCount(0);

      // A pending one: both verdicts are meaningful.
      await page.getByRole("row", { name: /Good but the sizing runs small/ }).first().click();
      await expect(panel.getByRole("button", { name: "Approve" })).toBeVisible();
      await expect(panel.getByRole("button", { name: "Reject" })).toBeVisible();
    });

    test("opens media in a lightbox rather than sending the merchant to a new tab", async ({ page }) => {
      const problems = collectProblems(page);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(REVIEWS);

      await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();
      await page.getByRole("button", { name: "View photo full size" }).first().click();

      const lightbox = page.locator("#review-media-modal");
      await expect(lightbox).toBeVisible();
      await expect(lightbox.getByRole("img")).toBeVisible();

      await lightbox.getByRole("button", { name: "Close", exact: true }).first().click();
      await expect(lightbox).toBeHidden();
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test("arrow keys move down the queue", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(REVIEWS);

      const firstRow = page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first();
      await firstRow.click();
      const panel = page.getByRole("complementary", { name: "Review details" });
      await expect(panel).toContainText("Excellent quality and fast delivery");

      await firstRow.press("ArrowDown");
      await expect(panel).toContainText("Good but the sizing runs small");
    });
  });

  test("has an empty state rather than an empty table", async ({ page }) => {
    await page.goto("/?screen=reviews-next-empty");

    await expect(page.getByText("No reviews match these filters")).toBeVisible();
    // Scoped to the reviews table by name, not `tbody tr`: Playwright pierces shadow DOM, and
    // an unscoped row selector also matches the calendar grids inside the two s-date-fields in
    // the filters popover — twelve week rows that have nothing to do with reviews.
    await expect(page.getByRole("table", { name: "Reviews" })).toHaveCount(0);
  });

  test.describe("responsive", () => {
    for (const viewport of VIEWPORTS) {
      test(`fits ${viewport.name} (${viewport.width}px) without a horizontal page scroll`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(REVIEWS);
        await expect(page.locator("s-page")).toBeVisible();

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
      });
    }

    test("sheds the product column before the customer column", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.goto(REVIEWS);
      await expect(page.getByRole("columnheader", { name: "Product" })).toBeVisible();

      // With the panel docked the table is cramped, and Product is the column the detail
      // beside it already names.
      await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();
      await expect(page.getByRole("columnheader", { name: "Product" })).toBeHidden();
      await expect(page.getByRole("columnheader", { name: "Customer" })).toBeVisible();
    });
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);
    await expect(page.locator("s-page")).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });

  test("the detail panel has no serious or critical accessibility violations either", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REVIEWS);
    await page.getByRole("row", { name: /Excellent quality and fast delivery/ }).first().click();
    await expect(page.getByRole("complementary", { name: "Review details" })).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });
});

// Found in the real admin, on Verve Online: the product's AI summary was drawn on top of the
// Customer / Product rows, because s-box lays out as display: contents and its background kept
// the height of the heading alone. The fixture had no summary, so the harness never drew it.
// Measured, not eyeballed: the summary has to end before the facts below it begin.
test.describe("the detail panel's AI summary", () => {
  test("sits above the review facts, never on top of them", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/?screen=reviews-next");
    await page.getByRole("row").nth(1).click();

    const summary = page.getByRole("region", { name: "What customers say about this product" });
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Brown Ceramic Plate");

    const summaryBox = await summary.boundingBox();
    const factsBox = await page.locator("dl").first().boundingBox();
    expect(summaryBox && factsBox, "missing a box").toBeTruthy();
    expect(summaryBox!.y + summaryBox!.height).toBeLessThanOrEqual(factsBox!.y);
  });

  test("still holds its text at phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/?screen=reviews-next");
    await page.getByRole("row").nth(1).click();

    const summary = page.getByRole("region", { name: "What customers say about this product" });
    const box = await summary.boundingBox();
    const scrollHeight = await summary.evaluate((node) => node.scrollHeight);
    expect(box).toBeTruthy();
    // The box is as tall as what it holds — nothing spills out of it.
    expect(Math.abs(scrollHeight - box!.height)).toBeLessThanOrEqual(2);
  });
});

// Found in the real admin: Reviews' status=PENDING followed the merchant to Requests, where no
// request has that status, so a store with 55 requests showed "No requests yet".
test.describe("links to other screens carry Shopify's parameters, not this screen's filters", () => {
  const PENDING = "/?screen=reviews-next-pending-embedded";

  test("the Review Requests tab keeps the shop and drops status", async ({ page }) => {
    await page.goto(PENDING);

    const href = await page
      .getByRole("navigation", { name: /workspace/i })
      .getByRole("link", { name: "Review Requests" })
      .getAttribute("href");

    expect(href).toContain("shop=verveonline.myshopify.com");
    expect(href).toContain("host=aG9zdA");
    expect(href).not.toContain("status=");
  });

  test("Import reviews keeps the shop and drops status", async ({ page }) => {
    await page.goto(PENDING);

    const href = await page.getByRole("link", { name: "Import reviews" }).getAttribute("href");
    expect(href).toContain("shop=verveonline.myshopify.com");
    expect(href).not.toContain("status=");
  });
});

// Found in the real admin: the reply box listened for `change`, which a Polaris text area fires
// only on blur, so "Publish reply" stayed disabled while the merchant typed. fill() fires input
// and change together and hid it; pressSequentially types like a person.
test("Publish reply wakes up while the merchant is still typing", async ({ page }) => {
  await page.goto("/?screen=reviews-next");
  await page.getByRole("row").nth(1).click();
  await page.getByRole("button", { name: /Write a reply|Edit reply/ }).first().click();

  const box = page.getByRole("textbox", { name: "Your reply" });
  await box.click();
  await box.pressSequentially("Thanks!");

  // Still focused — no blur has happened.
  await expect(box).toBeFocused();
  await expect(page.getByRole("button", { name: "Publish reply" })).toBeEnabled();
});

// Found in the real admin: at the bottom of the panel, Approve / Reject / Archive were below the
// fold on any admin window under ~1,000px tall. They sit under the title now.
test.describe("the moderation actions are on screen as soon as a review opens", () => {
  for (const [width, height] of [
    [1300, 700],
    [900, 700],
    [390, 700],
  ] as const) {
    test(`at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/?screen=reviews-next");
      await page.getByRole("row").nth(1).click();

      const archive = page.getByRole("button", { name: /^(Archive|Restore)$/ });
      await expect(archive).toBeVisible();
      const box = await archive.boundingBox();
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    });
  }
});

// Found while testing writes on Verve Online: Delete review removed the review in one click, and
// nothing in the app can bring a deleted review back.
test.describe("deleting a review asks first", () => {
  test("from the detail panel, and Cancel keeps it", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/?screen=reviews-next");
    await page.getByRole("row").nth(1).click();

    const panel = page.getByRole("complementary", { name: "Review details" });
    await panel.getByRole("button", { name: "Delete review" }).click();

    // The heading lives in the modal's shadow dialog; the body is slotted into it from here.
    await expect(page.getByRole("dialog")).toContainText("Delete this review?");
    const modal = page.locator("s-modal#reviews-delete-modal");
    await expect(modal.getByText(/cannot be brought back/)).toBeVisible();

    await modal.getByRole("button", { name: "Cancel" }).click();
    await expect(panel).toBeVisible();
  });

  test("in bulk, naming how many", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/?screen=reviews-next");
    const boxes = page.getByRole("row").getByRole("checkbox");
    await boxes.nth(1).check();
    await boxes.nth(2).check();

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Delete 2 reviews?");
  });
});
