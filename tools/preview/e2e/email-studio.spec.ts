import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 4 rebuild of Email Studio. The harness answers the preview post with a stand-in
// render that echoes the draft (see fixtures.ts's emailPreviewHtml), so these drive the real
// loop: edit a field, the screen posts the draft, the sandboxed frame shows what came back.
const STUDIO = "/?screen=email-studio-next";
const FREE_REMINDER = "/?screen=email-studio-next-free-reminder";

const preview = (page: import("@playwright/test").Page) => page.frameLocator('iframe[title="Email preview"]');

async function openGroup(page: import("@playwright/test").Page, title: string) {
  const group = page.locator("details").filter({ has: page.locator("summary").getByText(title, { exact: true }) });
  if (await group.evaluate((node) => (node as HTMLDetailsElement).open)) return;
  await group.locator("summary").click();
}

test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(STUDIO);

  await expect(page.locator("s-page")).toHaveText(/Email templates/);
  expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the screen that shipped is still what an unflagged store gets", async ({ page }) => {
  await page.goto("/?screen=email-studio");

  await expect(page.locator("s-page")).toHaveCount(0);
});

test.describe("templates", () => {
  test("offers the four as real links, marking the current one", async ({ page }) => {
    await page.goto(STUDIO);

    const nav = page.getByRole("navigation", { name: "Email templates" });
    await expect(nav.getByRole("link")).toHaveCount(4);
    await expect(nav.getByRole("link", { name: /Review Request/ })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: /Reminder #1/ })).toHaveAttribute("href", /type=reminder_1/);
  });

  // Editing is free on every plan; only sending a reminder automatically is Pro.
  test("a Free store can edit a reminder, and is told sending needs Pro", async ({ page }) => {
    await page.goto(FREE_REMINDER);

    await expect(page.getByText("You can write this now; it sends on Pro")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Subject" })).toBeEnabled();
  });
});

test.describe("the preview is the server's render of the draft", () => {
  test("shows the rendered draft in a sandboxed frame", async ({ page }) => {
    await page.goto(STUDIO);

    const frame = page.locator('iframe[title="Email preview"]');
    await expect(frame).toHaveAttribute("sandbox", "");
    await expect(preview(page).locator("[data-preview-heading]")).not.toBeEmpty();
  });

  test("an edit reaches the preview after the debounce", async ({ page }) => {
    await page.goto(STUDIO);

    await page.getByRole("textbox", { name: "Heading" }).fill("How was your order?");
    await expect(preview(page).locator("[data-preview-heading]")).toHaveText("How was your order?");
  });

  test("the appearance toggle re-renders in the other palette without changing the draft", async ({ page }) => {
    await page.goto(STUDIO);

    await page.getByRole("group", { name: "Preview appearance" }).getByRole("button", { name: "Dark" }).click();
    await expect(preview(page).locator("[data-preview-theme]")).toHaveText("dark");
    await expect(page.getByText(/the saved appearance stays light/)).toBeVisible();
  });

  // The legacy pane said "fix the 2 issues listed above" and listed nothing above it.
  test("an invalid draft pauses the preview and lists exactly what is wrong", async ({ page }) => {
    await page.goto(STUDIO);

    await page.getByRole("textbox", { name: "Subject" }).fill("");
    await page.getByRole("textbox", { name: "Heading" }).fill("");

    const paused = page.getByRole("status").filter({ hasText: "The preview is paused" });
    await expect(paused).toBeVisible();
    await expect(paused).toContainText("Subject can't be empty.");
    await expect(paused).toContainText("Heading can't be empty.");
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  });

  // An unknown {{token}} is sent literally, so catching it before save is what stops
  // "{{frist_name}}" reaching a customer.
  test("refuses an unknown variable", async ({ page }) => {
    await page.goto(STUDIO);

    await page.getByRole("textbox", { name: "Subject" }).fill("Hi {{frist_name}}");
    await expect(page.getByText(/Unknown variable: {{frist_name}}/)).toBeVisible();
  });
});

test.describe("editing", () => {
  test("a variable button inserts its token into the field it belongs to", async ({ page }) => {
    await page.goto(STUDIO);

    const subject = page.getByRole("textbox", { name: "Subject" });
    await subject.fill("Thanks");
    await page.getByRole("group", { name: "Insert a variable" }).first().getByRole("button", { name: "{{store_name}}" }).click();
    await expect(subject).toHaveValue("Thanks {{store_name}}");
  });

  test("HTML mode swaps the editor for one HTML field", async ({ page }) => {
    await page.goto(STUDIO);

    await page.getByRole("checkbox", { name: /Write it in HTML myself/ }).click();
    await expect(page.getByRole("textbox", { name: "Email HTML" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Heading" })).toHaveCount(0);
  });

  test("blocks reorder with labelled buttons, and the button block cannot be left out", async ({ page }) => {
    await page.goto(STUDIO);
    await openGroup(page, "Order of the blocks");

    await expect(page.getByRole("button", { name: "Move Heading up" })).toBeVisible();
    await expect(page.getByText("Always sent")).toBeVisible();
    await expect(page.getByText("↑")).toHaveCount(0);
  });

  // Removing the footer credit is the one Pro control here, and is enforced server-side too.
  test("the Powered by toggle is Pro, and says so on Free", async ({ page }) => {
    await page.goto(FREE_REMINDER);
    await openGroup(page, "Header and footer");

    await expect(page.getByRole("checkbox", { name: /Powered by Imagyn Reviews/ })).toBeDisabled();
    await expect(page.getByText("Removing it needs Pro.")).toBeVisible();
  });

  test("Save waits for a change, and Discard puts it back", async ({ page }) => {
    await page.goto(STUDIO);

    const save = page.getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeDisabled();

    const heading = page.getByRole("textbox", { name: "Heading" });
    const original = await heading.inputValue();
    await heading.fill("Something new");
    await expect(save).toBeEnabled();

    await page.getByRole("button", { name: "Discard" }).click();
    await expect(heading).toHaveValue(original);
  });
});

test.describe("store-wide settings are separate from this email", () => {
  test("are under their own heading, and say they save at once", async ({ page }) => {
    await page.goto(STUDIO);

    await expect(page.getByRole("heading", { name: "Every email" })).toBeVisible();
    await expect(page.getByText(/save as soon as you change them/)).toBeVisible();
  });

  test("the sender facts are stated plainly", async ({ page }) => {
    await page.goto(STUDIO);
    await openGroup(page, "Who it comes from");

    await expect(page.getByText(/requests\+verveoutdoor\.com@notifications\.imagyn\.co — a verified sending domain/)).toBeVisible();
    await expect(page.getByText("hello@verveoutdoor.com")).toBeVisible();
  });

  test("a Free store cannot set a sender name, and is told why", async ({ page }) => {
    await page.goto(FREE_REMINDER);
    await openGroup(page, "Who it comes from");

    await expect(page.getByRole("textbox", { name: "Sender name" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save sender name" })).toHaveCount(0);
  });
});

// window.confirm, before. It replaces the email immediately.
test("restoring the original email asks first, and says what it leaves alone", async ({ page }) => {
  await page.goto(STUDIO);
  await openGroup(page, "Test and reuse");
  await page.getByRole("button", { name: "Restore the original email" }).click();

  const modal = page.locator("#email-restore-modal");
  await expect(modal).toContainText("straight away");
  await expect(modal).toContainText("The other emails, the sender and the shared logo are unchanged");
});

test("a test send needs an address and a valid draft", async ({ page }) => {
  await page.goto(STUDIO);
  await openGroup(page, "Test and reuse");

  const send = page.getByRole("button", { name: "Send test" });
  await expect(send).toBeDisabled();
  await page.getByRole("textbox", { name: "Send this draft to" }).fill("me@example.com");
  await expect(send).toBeEnabled();
});

test.describe("responsive", () => {
  for (const width of [1440, 1200, 1040, 768, 390]) {
    test(`fits ${width}px without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(STUDIO);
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
  await page.goto(STUDIO);
  await expect(page.locator("s-page")).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .exclude('iframe[title="Email preview"]')
    .analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});
