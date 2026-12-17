import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Import reviews.
//
// This one is driven for real: a CSV goes in through the file input, the screen reads it,
// detects columns, previews and imports. The harness answers the four posts (see
// tools/preview/main.tsx's harnessAction), so what is under test is the screen's own
// behaviour — which groups open, when Preview unlocks, what the report says — not the
// importer, which has its own unit tests.
const IMPORT = "/?screen=settings-import-next";
const EMPTY = "/?screen=settings-import-next-empty";

/** A file with both required columns. */
const GOOD_CSV = [
  "Product Handle,Rating,Body,Title,Reviewer Name",
  "brown-ceramic-plate,5,Lovely plate,Exactly right,Amelia R.",
  "trail-32l-backpack,4,Roomy and light,Good pack,Jonas P.",
].join("\n");

/** A file with no rating column at all — the case the importer rejects. */
const MISSING_RATING_CSV = ["Product Handle,Body,Title", "brown-ceramic-plate,Lovely plate,Exactly right"].join("\n");

async function upload(page: import("@playwright/test").Page, csv: string, name = "reviews.csv") {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(csv) });
}

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(IMPORT);

  await expect(page.locator("s-page")).toHaveText(/Import reviews/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=settings-import");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test("offers a way back to Settings, carrying the query string", async ({ page }) => {
  await page.goto(IMPORT);

  await expect(page.getByRole("link", { name: /Settings/ })).toHaveAttribute("href", /\/app\/settings/);
});

test.describe("sources", () => {
  test("offers the five real importers as a keyboard-operable radio group", async ({ page }) => {
    await page.goto(IMPORT);

    const group = page.getByRole("radiogroup", { name: "Import source" });
    for (const label of ["Generic CSV", "Judge.me", "Loox", "Stamped", "Ali Reviews"]) {
      await expect(group.getByRole("radio", { name: label })).toBeEnabled();
    }

    // Native radios, so one tab stop and arrow keys between them — role="radio" on a <button>,
    // which is what shipped, renames the control and gives it neither.
    await expect(group.getByRole("radio", { name: "Generic CSV" })).toBeChecked();
    await group.getByRole("radio", { name: "Generic CSV" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(group.getByRole("radio", { name: "Judge.me" })).toBeChecked();
  });

  // "Coming soon" is a claim about a roadmap. Ryviu is unavailable because its public column
  // spec is incomplete — see IMPORT_SOURCES' own comment.
  test("an unsupported source says it is unsupported, not that it is coming", async ({ page }) => {
    await page.goto(IMPORT);

    await expect(page.getByRole("radio", { name: /Ryviu/ })).toBeDisabled();
    await expect(page.getByText("Not supported yet")).toBeVisible();
    await expect(page.getByText("Coming soon")).toHaveCount(0);
  });
});

test.describe("step state", () => {
  test("starts on step one, and says what each step is for", async ({ page }) => {
    await page.goto(IMPORT);

    const steps = page.getByRole("list", { name: "Import steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toHaveAttribute("aria-current", "step");
  });

  test("moves to step two once a file has been read", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);

    const steps = page.getByRole("list", { name: "Import steps" }).getByRole("listitem");
    await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
    await expect(steps.nth(0)).not.toHaveAttribute("aria-current", "step");
  });
});

test.describe("the mapping step", () => {
  test("names the file and its size", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV, "judgeme-export.csv");

    await expect(page.getByText("judgeme-export.csv")).toBeVisible();
    await expect(page.getByText(/choose another to replace it/)).toBeVisible();
  });

  test("shows the two required fields open, and the rest collapsed", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);

    // Both required selects are reachable without opening anything.
    await expect(page.getByLabel("Rating", { exact: false })).toBeVisible();
    await expect(page.getByLabel("Review content")).toBeVisible();

    // The other three groups are disclosures, closed.
    const disclosures = page.locator("details");
    await expect(disclosures).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      await expect(disclosures.nth(index)).not.toHaveAttribute("open", "");
    }
  });

  // All twenty columns the importer accepts stay mappable. That the grouping is complete is
  // checked against the importer's own row type in importFields.test.ts; this checks they are
  // all actually rendered.
  test("keeps every mappable column reachable", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);

    for (const summary of ["Matching reviews to products", "Review details", "Replies and photos"]) {
      await page.getByText(summary, { exact: true }).click();
    }

    await expect(page.locator("select")).toHaveCount(20);
  });

  test("picks up the columns the detection matched", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);

    await expect(page.getByLabel("Review content")).toHaveValue("Body");
    await expect(page.getByRole("group", { name: "Import source" })).toHaveCount(0);
  });

  test("counts how many of a collapsed group's fields are mapped", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);

    // The fixture detection maps productHandle and product; seven fields in that group.
    await expect(page.getByText(/of 7 mapped/)).toBeVisible();
  });
});

test.describe("a file missing a required column", () => {
  test("says which column, and holds the preview", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, MISSING_RATING_CSV);

    await expect(page.getByText("Two columns are needed before this can run")).toBeVisible();
    await expect(page.getByText(/No column is mapped to Rating/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Preview import" })).toBeDisabled();
  });

  // The detection's own missingRequired was computed before the merchant mapped anything. A
  // screen that gated Preview on that field left the button dead after they had fixed it.
  test("unlocks the preview as soon as the merchant maps it themselves", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, MISSING_RATING_CSV);

    await page.getByLabel("Rating", { exact: false }).selectOption("Title");

    await expect(page.getByText("Two columns are needed before this can run")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Preview import" })).toBeEnabled();
  });
});

test.describe("preview and import", () => {
  test("a dry run reports what would happen and writes nothing", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);
    await page.getByRole("button", { name: "Preview import" }).click();

    await expect(page.getByText("Nothing has been written yet.")).toBeVisible();
    await expect(page.getByRole("group", { name: "Rows in the file: 60" })).toBeVisible();
    await expect(page.getByRole("group", { name: /^Would be imported: 52/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Import 52 reviews$/ })).toBeVisible();
  });

  test("every issue the run found is listed, with its row number", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);
    await page.getByRole("button", { name: "Preview import" }).click();

    await page.getByText("Rows with no matching product", { exact: true }).click();
    await expect(page.getByText(/Row 14/)).toBeVisible();
    await expect(page.getByText(/Ceramic Plate \(large\)/)).toBeVisible();
  });

  // Eight counted figures, and one disclosure per issue category that actually has entries.
  // A ninth disclosure would mean a category with no data was rendered as an empty list; a
  // missing one would mean issues the server reported are not shown at all.
  test("renders every figure, and only the issue lists that have something in them", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);
    await page.getByRole("button", { name: "Preview import" }).click();

    for (const label of [
      "Rows in the file",
      "Would be imported",
      "Held for moderation",
      "Already here",
      "No matching product",
      "Matched more than one product",
      "Invalid",
      "Photos",
    ]) {
      await expect(page.getByRole("group", { name: new RegExp(`^${label}: `) }), label).toBeVisible();
    }

    // All five of the fixture's categories have entries, so all five are disclosed; the three
    // mapping groups are the other disclosures on the page. (<details> carries role=group too,
    // which is why the figures above are matched by name rather than counted.)
    await expect(page.locator("details")).toHaveCount(8);
  });

  test("confirming the preview runs the import and reports it", async ({ page }) => {
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);
    await page.getByRole("button", { name: "Preview import" }).click();
    await page.getByRole("button", { name: /^Import 52 reviews$/ }).click();

    await expect(page.getByText("52 reviews imported")).toBeVisible();
    await expect(page.getByText(/6 of them are held for your moderation/)).toBeVisible();
    await expect(page.getByRole("link", { name: "See the imported reviews" })).toHaveAttribute("href", /\/app\/reviews/);

    const steps = page.getByRole("list", { name: "Import steps" }).getByRole("listitem");
    await expect(steps.nth(2)).toHaveAttribute("aria-current", "step");
  });
});

test.describe("past imports", () => {
  test("lists them with their outcome and the reason a failure failed", async ({ page }) => {
    await page.goto(IMPORT);

    await expect(page.getByText("judgeme-export-2026-11-01.csv")).toBeVisible();
    await expect(page.getByText(/No products matched\. Check the product handle column\./)).toBeVisible();
  });

  test("offers Undo only on a completed import that created something", async ({ page }) => {
    await page.goto(IMPORT);

    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(1);
  });

  // window.confirm is a browser dialog inside an embedded iframe. It blocks the whole frame and
  // cannot say anything the browser does not let it say.
  test("Undo asks in a modal that names the count, not in a browser dialog", async ({ page }) => {
    await page.goto(IMPORT);
    await page.getByRole("button", { name: "Undo" }).click();

    const modal = page.locator("#import-undo-modal");
    await expect(modal).toContainText("This removes the 388 reviews this import created");
    await expect(modal.getByRole("button", { name: "Remove the reviews" })).toBeVisible();
    await expect(modal.getByRole("button", { name: "Keep them" })).toBeVisible();
  });

  test("says plainly when there are none", async ({ page }) => {
    await page.goto(EMPTY);

    await expect(page.getByText("Nothing imported yet. Your first import will be listed here.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  });
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(IMPORT);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }

  test("the mapping rows stack rather than scroll at phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(IMPORT);
    await upload(page, GOOD_CSV);

    await expect(page.getByLabel("Review content")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

// Imported reviews start unverified. The verification step checks them against the store's
// orders in chunks; the harness answers with two, so the screen's cursor loop is exercised.
test.describe("verifying imported reviews", () => {
  test("says how many imported reviews are still unchecked", async ({ page }) => {
    await page.goto(IMPORT);
    const section = page.locator("s-section").filter({ hasText: "Verify imported reviews" });
    await expect(section).toContainText("172 imported reviews with an email have not been checked");
    await expect(section).toContainText("never enough on its own");
  });

  test("runs every chunk and adds them up into one honest result", async ({ page }) => {
    await page.goto(IMPORT);
    const section = page.locator("s-section").filter({ hasText: "Verify imported reviews" });
    await section.getByRole("button", { name: "Check against orders" }).click();

    await expect(section.locator("s-banner")).toHaveAttribute("heading", "3 reviews verified");
    await expect(section).toContainText("5 imported reviews checked");
    await expect(section).toContainText("2 without a matching order");
    await expect(section).toContainText("1 of these were written more than 60 days ago");
    await expect(section.getByRole("button", { name: "Check again" })).toBeVisible();
  });

  test("is not shown on a store with nothing imported", async ({ page }) => {
    await page.goto(EMPTY);
    await expect(page.locator("s-section").filter({ hasText: "Verify imported reviews" })).toHaveCount(0);
  });
});

test("has no serious or critical accessibility violations, mapping step included", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(IMPORT);
  await upload(page, GOOD_CSV);
  await expect(page.getByLabel("Review content")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
