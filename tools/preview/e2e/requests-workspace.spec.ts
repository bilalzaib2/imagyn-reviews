import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { collectProblems } from "./support";

// The Stage 3 rebuild of the Review requests workspace. Almost none of this is visible to the
// unit suite: Polaris elements only become real once their script upgrades them, the split
// layout is a media query, the order picker loads through a resource route, and the send and
// edit flows are custom elements opened imperatively.
const REQUESTS = "/?screen=requests-next";

/** Shopify's own embedded breakpoints, plus the width the split layout turns on at. */
const VIEWPORTS = [
  { name: "wide", width: 1440, height: 1000 },
  { name: "split threshold", width: 1200, height: 900 },
  { name: "narrow desktop", width: 1040, height: 900 },
  { name: "tablet", width: 768, height: 900 },
  { name: "phone", width: 390, height: 844 },
];

const openDetail = async (page: import("@playwright/test").Page) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(REQUESTS);
  await page.getByRole("row", { name: /Amelia Hartley/ }).first().click();
  return page.getByRole("complementary", { name: "Request details" });
};

test.describe("Review requests — redesign", () => {
  test("renders through the route's flag dispatch, with Polaris upgraded", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REQUESTS);

    await expect(page.locator("s-page")).toHaveText(/Review requests/);
    expect(await page.evaluate(() => customElements.get("s-page") !== undefined)).toBe(true);
    await expect(page.getByRole("button", { name: "Send request" })).toBeVisible();

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the workspace that shipped is still what an unflagged store gets", async ({ page }) => {
    await page.goto("/?screen=requests");

    await expect(page.locator("s-page")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Requests" })).toBeVisible();
  });
});

test.describe("every action is reachable without opening anything", () => {
  // The same trap the Reviews workspace hit: s-menu renders only its s-button children and its
  // items never reach the accessibility tree without the commandFor invoker API. Nothing a
  // merchant needs goes behind one, so these are all directly on the page.
  test("Automation and Email templates are real links out of the workspace", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REQUESTS);

    const automation = page.getByRole("link", { name: "Automation" });
    await expect(automation).toBeVisible();
    await expect(automation).toHaveAttribute("href", /\/app\/settings\/requests/);

    const templates = page.getByRole("link", { name: "Email templates" });
    await expect(templates).toBeVisible();
    await expect(templates).toHaveAttribute("href", /\/app\/email-studio/);

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("the lifecycle actions are on the panel, and each can take focus", async ({ page }) => {
    const panel = await openDetail(page);

    // A scheduled request: everything is still meaningful.
    for (const name of ["Send now", "Reschedule", "Edit", "Cancel", "Delete"]) {
      const control = panel.getByRole("button", { name, exact: true });
      await expect(control, `${name} is missing`).toBeVisible();
      await control.focus();
      await expect(control, `${name} cannot take focus`).toBeFocused();
    }
  });

  // getAvailableActions mirrors review-request.server.ts's own guards: a completed request has
  // its review already, so there is nothing left to send, reschedule, edit or cancel.
  test("a completed request offers only what would still do something", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REQUESTS);
    await page.getByRole("row", { name: /Priya Raghunathan/ }).first().click();

    const panel = page.getByRole("complementary", { name: "Request details" });
    await expect(panel.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
    for (const name of ["Send now", "Reschedule", "Edit", "Cancel"]) {
      await expect(panel.getByRole("button", { name, exact: true }), `${name} should not be offered`).toHaveCount(0);
    }
  });
});

test.describe("the queue", () => {
  // The screen that shipped refreshed the table with `dataFetcher.load()` and left the address
  // bar alone, so a filtered queue could not be bookmarked, shared or returned to with Back,
  // and a reload silently dropped it. The loader has always read these from the query string;
  // the rebuilt screen changes them with a real navigation.
  //
  // The harness runs a memory router, so page.url() cannot show that. What it can show is the
  // half that makes a deep link work: the controls take their state from the loader, which
  // takes it from the query string. Arriving at ?status=failed therefore shows a queue
  // filtered to failed, with the control saying so.
  test("takes its filter state from the URL, so a deep link arrives filtered", async ({ page }) => {
    await page.goto("/?screen=requests-next-filtered");

    await page.getByRole("button", { name: /^Filters/ }).click();
    const popover = page.locator("#requests-filters-menu");

    await expect(popover.getByLabel("Status")).toHaveValue("failed");
    await expect(popover.getByLabel("Date")).toHaveValue("next7");
  });

  test("a filter change is a navigation, not a silent table swap", async ({ page }) => {
    await page.goto("/?screen=requests-next-slow");

    await page.getByRole("button", { name: /^Filters/ }).click();
    await page.locator("#requests-filters-menu").getByLabel("Status").selectOption("failed");

    // Only a real navigation puts the route into a loading state; a fetcher refresh would not.
    await expect(page.getByRole("status")).toHaveText(/Refreshing requests/);
  });

  test("offers native controls in the filters popover, not hand-made ones", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto(REQUESTS);

    await page.getByRole("button", { name: /^Filters/ }).click();
    const popover = page.locator("#requests-filters-menu");

    for (const label of ["Status", "Date", "Sort"]) {
      await expect(popover.getByLabel(label, { exact: true })).toBeVisible();
    }

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("selecting rows replaces the count with a bulk bar, in place", async ({ page }) => {
    await page.goto(REQUESTS);

    const results = page.getByText(/Showing \d+–\d+ of/);
    await expect(results).toBeVisible();

    await page.getByRole("checkbox", { name: /^Select the request for/ }).first().check();

    await expect(results).toBeHidden();
    await expect(page.getByText("1 selected")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Send now/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel selected" })).toBeVisible();
  });

  // bulkSend is resendRequest under the hood, and a completed request cannot be resent. The
  // bar counts how many of the selection the server would actually act on rather than implying
  // it will send them all.
  test("says how many of the selection can actually be sent", async ({ page }) => {
    await page.goto(REQUESTS);

    await page.getByRole("checkbox", { name: /^Select the request for/ }).first().check();
    await expect(page.getByRole("button", { name: "Send now (1)" })).toBeVisible();

    await page.getByRole("checkbox", { name: /^Select every request/ }).check();
    // Two of the ten fixture requests are completed, so eight remain eligible.
    await expect(page.getByRole("button", { name: "Send now (8 eligible)" })).toBeVisible();
  });

  test("announces loading and shows a skeleton while a filter is in flight", async ({ page }) => {
    await page.goto("/?screen=requests-next-slow");
    await expect(page.getByRole("table", { name: "Review requests" })).toBeVisible();

    await page.getByRole("button", { name: /^Filters/ }).click();
    await page.locator("#requests-filters-menu").getByLabel("Status").selectOption("failed");

    await expect(page.getByRole("status")).toHaveText(/Refreshing requests/);
    await expect(page.getByRole("table", { name: "Review requests" })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("status")).toHaveText("");
  });

  test("has an empty state rather than an empty table", async ({ page }) => {
    await page.goto("/?screen=requests-next-empty");

    await expect(page.getByText("No review requests yet")).toBeVisible();
    await expect(page.getByRole("table", { name: "Review requests" })).toHaveCount(0);
  });
});

test.describe("a failed load is recoverable", () => {
  test("replaces the table with an error that offers a retry", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/?screen=requests-next-error");

    const alert = page.getByRole("alert");
    await expect(alert).toHaveCount(1);
    await expect(alert).toContainText("Unable to load requests");
    await expect(alert).toContainText("Shopify did not answer in time.");
    await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();

    await expect(page.getByRole("table", { name: "Review requests" })).toHaveCount(0);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  // The counts come from the query that failed, so a range here would be a number the app
  // cannot stand behind, and paging through a page that never arrived is meaningless.
  test("shows no counts and no pagination it cannot stand behind", async ({ page }) => {
    await page.goto("/?screen=requests-next-error");

    await expect(page.getByText(/Showing \d/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);
  });
});

test.describe("the detail panel", () => {
  test("shows the record as labelled facts and closes on the close button", async ({ page }) => {
    const problems = collectProblems(page);
    const panel = await openDetail(page);

    await expect(panel).toBeVisible();
    // Scoped to the schedule list: "Scheduled" and "Completed" are also lifecycle steps and a
    // status badge, so an unscoped text match finds three of each.
    for (const label of ["Email", "Product", "Order"]) {
      await expect(panel.getByRole("definition").or(panel.getByText(label, { exact: true })).first()).toBeVisible();
    }
    const schedule = panel.getByRole("heading", { name: "Schedule" }).locator("xpath=following-sibling::dl[1]");
    for (const label of ["Scheduled", "Sent", "Opened / clicked", "Completed", "Created"]) {
      await expect(schedule.getByText(label, { exact: true })).toBeVisible();
    }

    await panel.getByRole("button", { name: "Close request details" }).click();
    await expect(panel).toHaveCount(0);
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("docks beside the table on a wide screen and covers it on a narrow one", async ({ page }) => {
    const panel = await openDetail(page);

    expect(await panel.evaluate((el) => getComputedStyle(el).position)).toBe("relative");
    // Docked means no scrim: the queue beside it is still usable.
    await expect(page.getByRole("button", { name: "Dismiss request details" })).toBeHidden();

    await page.setViewportSize({ width: 1040, height: 900 });
    await expect(page.getByRole("button", { name: "Dismiss request details" })).toBeVisible();
    expect(await panel.evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  });

  test("links the request to the product it is about", async ({ page }) => {
    const panel = await openDetail(page);

    const link = panel.getByRole("link", { name: /Brown Ceramic Plate/ });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /\/app\/products\/prod_/);
  });

  test("shows the lifecycle as a timeline rather than a bare status word", async ({ page }) => {
    const panel = await openDetail(page);

    await expect(panel.getByRole("heading", { name: "Lifecycle" })).toBeVisible();
    await expect(panel.getByText("Request created")).toBeVisible();
    await expect(panel.getByText("Sending")).toBeVisible();
  });

  // Reminder dates are null for a Free store whether or not they were ever due, and an empty
  // date reads as "not yet" rather than "never". So the plan is said out loud instead.
  test("says reminders are off rather than showing two empty dates", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/?screen=requests-next-free");
    await page.getByRole("row", { name: /Amelia Hartley/ }).first().click();

    const panel = page.getByRole("complementary", { name: "Request details" });
    await expect(panel.getByText(/Reminders are off on this plan/)).toBeVisible();
    await expect(panel.getByText("Reminder 1")).toHaveCount(0);
  });

  test("offers the upgrade that turns them on", async ({ page }) => {
    await page.goto("/?screen=requests-next-free");

    await expect(page.getByText("Automatic reminders are a Pro feature")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute("href", /\/app\/billing/);
  });

  test("editing opens a form carrying that request's own values", async ({ page }) => {
    const problems = collectProblems(page);
    const panel = await openDetail(page);

    await panel.getByRole("button", { name: "Edit", exact: true }).click();
    const modal = page.locator("#requests-edit-modal");

    await expect(modal).toBeVisible();
    // Pre-filled from the row — the whole reason this cannot be a declarative trigger.
    await expect(modal.getByLabel("Order number")).toHaveValue("#1040");
    await expect(modal.getByLabel("Product")).toHaveValue("prod_0");

    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("rescheduling asks only for the new delay", async ({ page }) => {
    const panel = await openDetail(page);

    await panel.getByRole("button", { name: "Reschedule" }).click();
    const modal = page.locator("#requests-edit-modal");

    await expect(modal).toBeVisible();
    await expect(modal.getByLabel("Send after")).toBeVisible();
    await expect(modal.getByLabel("Product")).toHaveCount(0);
  });

  test("cancelling and deleting both confirm first, and say which is which", async ({ page }) => {
    const panel = await openDetail(page);
    const modal = page.locator("#requests-confirm-modal");

    await panel.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(modal).toBeVisible();
    await expect(modal).toContainText("stops the request from sending");
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();

    await panel.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(modal).toBeVisible();
    await expect(modal).toContainText("cannot be undone");
  });
});

test.describe("sending a request", () => {
  const openSend = async (page: import("@playwright/test").Page) => {
    await page.goto(REQUESTS);
    await page.getByRole("button", { name: "Send request" }).first().click();
    const modal = page.locator("#requests-send-modal");
    await expect(modal).toBeVisible();
    return modal;
  };

  test("offers the four real sources", async ({ page }) => {
    const modal = await openSend(page);

    for (const label of ["Shopify orders", "Individual customer", "Customer segment", "Upload CSV"]) {
      await expect(modal.getByRole("tab", { name: label })).toBeVisible();
    }
    // None of them is a placeholder: every one is wired to a real intent.
    await expect(modal.getByText("Coming soon")).toHaveCount(0);
  });

  test("loads real orders and lets an eligible line item be chosen", async ({ page }) => {
    const problems = collectProblems(page);
    const modal = await openSend(page);

    const eligible = modal.getByRole("checkbox", { name: /Brown Ceramic Plate/ });
    await expect(eligible).toBeEnabled();
    await eligible.check();

    await expect(modal.getByRole("button", { name: "Send 1 request" })).toBeEnabled();
    expect(problems, problems.join("\n")).toEqual([]);
  });

  // Each of these is a real reason the server would refuse, shown rather than hidden: the
  // merchant asked to see these orders, and "already reviewed" is an answer to that.
  test("shows why a line item cannot be chosen, and does not let it be", async ({ page }) => {
    const modal = await openSend(page);

    for (const [product, reason] of [
      ["Merino Wool", "Reviewed"],
      ["Trail 32L Backpack", "Request pending"],
      ["Cast Iron Skillet", "No customer email available"],
    ] as const) {
      const row = modal.locator("li").filter({ hasText: product });
      await expect(row.getByText(reason)).toBeVisible();
      await expect(row.getByRole("checkbox")).toBeDisabled();
    }
  });

  test("select-all takes only the eligible ones", async ({ page }) => {
    const modal = await openSend(page);

    await modal.getByRole("checkbox", { name: /Select every eligible order/ }).check();

    // One of the four fixture line items is eligible; the other three each have a reason.
    await expect(modal.getByRole("button", { name: "Send 1 request" })).toBeVisible();
  });

  test("nothing can be sent until something is chosen", async ({ page }) => {
    const modal = await openSend(page);

    await expect(modal.getByRole("button", { name: "Send requests" })).toBeDisabled();
  });

  test("the CSV tab asks for a file and a default delay", async ({ page }) => {
    const modal = await openSend(page);

    await modal.getByRole("tab", { name: "Upload CSV" }).click();
    await expect(modal.getByLabel("CSV file")).toBeVisible();
    await expect(modal.getByLabel("Default delay")).toBeVisible();
    await expect(modal.getByRole("button", { name: "Send requests from file" })).toBeDisabled();
  });

  test("a segment has to be chosen before its orders are fetched", async ({ page }) => {
    const modal = await openSend(page);

    await modal.getByRole("tab", { name: "Customer segment" }).click();
    await expect(modal.getByText("Choose a segment to see the customers it matches.")).toBeVisible();

    await modal.getByLabel("Segment").selectOption("eligible");
    await expect(modal.getByRole("checkbox", { name: /Brown Ceramic Plate/ })).toBeVisible();
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await openSend(page);

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

    expect(blocking, blocking.join("\n")).toEqual([]);
  });
});

test.describe("responsive", () => {
  for (const viewport of VIEWPORTS) {
    test(`fits ${viewport.name} (${viewport.width}px) without a horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(REQUESTS);
      await expect(page.locator("s-page")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);
    });
  }

  test("sheds the columns the panel beside it already shows", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto(REQUESTS);
    await expect(page.getByRole("columnheader", { name: "Order" })).toBeVisible();

    await page.getByRole("row", { name: /Amelia Hartley/ }).first().click();
    await expect(page.getByRole("columnheader", { name: "Order" })).toBeHidden();
    await expect(page.getByRole("columnheader", { name: "Customer" })).toBeVisible();
  });

  // With Status and Scheduled shed, those two facts have nowhere else to go, so they move in
  // beside the customer rather than disappearing with their columns.
  test("keeps the status and date on screen once their columns are gone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(REQUESTS);

    await expect(page.getByRole("columnheader", { name: "Status" })).toBeHidden();
    const firstRow = page.getByRole("row").nth(1);
    await expect(firstRow.getByText("Scheduled", { exact: true }).first()).toBeVisible();
    await expect(firstRow.getByText(/^Nov \d/).first()).toBeVisible();
  });
});

test("the workspace has no serious or critical accessibility violations", async ({ page }) => {
  await openDetail(page);

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);

  expect(blocking, blocking.join("\n")).toEqual([]);
});

// Found auditing the rebuilt workspace against the one it replaces, each pinned so it cannot
// come back quietly. Two of them were invisible to every other kind of test: a modal that
// stays open over its own success message still has all the right markup in it, and a CSV
// report that drops half its fields is a success message that happens to be incomplete.
test.describe("regressions found in the Stage 3 audit", () => {
  test("the edit form closes once the save has landed", async ({ page }) => {
    const panel = await openDetail(page);

    await panel.getByRole("button", { name: "Edit", exact: true }).click();
    const modal = page.locator("#requests-edit-modal");
    await expect(modal).toBeVisible();

    await modal.getByRole("button", { name: "Save changes" }).click();

    // The form is drawn by the panel but the reply arrives at the screen, so nothing was
    // closing it: the merchant was left looking at a dialog over its own success banner.
    await expect(modal).toBeHidden();
  });

  test("and so does the reschedule form", async ({ page }) => {
    const panel = await openDetail(page);

    await panel.getByRole("button", { name: "Reschedule" }).click();
    const modal = page.locator("#requests-edit-modal");
    await expect(modal).toBeVisible();

    await modal.getByRole("button", { name: "Reschedule" }).click();
    await expect(modal).toBeHidden();
  });

  test("clearing the filters empties the search box with them", async ({ page }) => {
    await page.goto(REQUESTS);

    await page.getByLabel("Search requests").fill("amelia");
    await page.getByRole("button", { name: /^Filters/ }).click();
    await page.locator("#requests-filters-menu").getByRole("button", { name: "Clear filters" }).click();

    // The box holds its own value so that typing does not navigate on every keystroke, which
    // meant dropping `search` from the query left the old term sitting in a box that was no
    // longer filtering anything.
    await expect(page.getByLabel("Search requests")).toHaveValue("");
  });

  test("Escape closes the detail panel", async ({ page }) => {
    const panel = await openDetail(page);

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
  });

  // The same queue-triage model as the Reviews workspace: a merchant who learns it on one
  // should not find it missing on the other.
  test("arrow keys move up and down the queue", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(REQUESTS);

    const firstRow = page.getByRole("row", { name: /Amelia Hartley/ }).first();
    await firstRow.click();
    const panel = page.getByRole("complementary", { name: "Request details" });
    await expect(panel).toContainText("Amelia Hartley");

    await firstRow.press("ArrowDown");
    await expect(panel).toContainText("Thomas Abernathy-Whitfield");

    await firstRow.press("ArrowUp");
    await expect(panel).toContainText("Amelia Hartley");
  });

  test.describe("a CSV import reports every outcome, not just the happy two", () => {
    const uploadCsv = async (page: import("@playwright/test").Page) => {
      await page.goto(REQUESTS);
      await page.getByRole("button", { name: "Send request" }).first().click();
      const modal = page.locator("#requests-send-modal");
      await modal.getByRole("tab", { name: "Upload CSV" }).click();
      await modal.getByLabel("CSV file").setInputFiles({
        name: "requests.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("email,name,product\na@example.com,A,Plate\n"),
      });
      await modal.getByRole("button", { name: "Send requests from file" }).click();
      // The modal has to still be open for any of this to be readable at all — the first
      // version of this report was drawn inside a dialog that closed itself on success.
      await expect(modal).toBeVisible();
      return modal;
    };

    test("names the rows whose product could not be matched", async ({ page }) => {
      const modal = await uploadCsv(page);

      // It said only "created, skipped" at first, so a file where rows named a product that
      // could not be matched reported a success and nothing about where those rows went.
      await expect(modal.getByText(/2 row\(s\) named a product that could not be matched/)).toBeVisible();
      await expect(modal.getByText(/Row 4: No product matched/)).toBeVisible();
    });

    test("names the rows that could not be read at all", async ({ page }) => {
      const modal = await uploadCsv(page);

      await expect(modal.getByText(/2 row\(s\) could not be read/)).toBeVisible();
      await expect(modal.getByText("Row 9: Email address is not valid")).toBeVisible();
    });

    test("counts the created and skipped rows against the file's total", async ({ page }) => {
      const modal = await uploadCsv(page);

      await expect(modal.getByText(/3 created, 1 skipped as already requested or reviewed, out of 12 rows/)).toBeVisible();
    });

    // Still open a moment later, not caught in the gap before it closed.
    test("stays open so the report can actually be read", async ({ page }) => {
      const modal = await uploadCsv(page);

      await page.waitForTimeout(1000);
      await expect(modal).toBeVisible();
      await expect(modal.getByText(/could not be read/)).toBeVisible();
    });

    // A clean import has nothing left to say, so it gets out of the way.
    test("but closes when there is nothing left to report", async ({ page }) => {
      await page.goto(REQUESTS);
      await page.getByRole("button", { name: "Send request" }).first().click();
      const modal = page.locator("#requests-send-modal");

      await modal.getByRole("checkbox", { name: /Brown Ceramic Plate/ }).check();
      await modal.getByRole("button", { name: "Send 1 request" }).click();

      await expect(modal).toBeHidden();
    });
  });
});

// Found in the real admin: at the bottom of the panel, Send now / Cancel / Delete were below the
// fold on any admin window under ~1,000px tall. They sit under the title now.
test.describe("the request actions are on screen as soon as a request opens", () => {
  for (const [width, height] of [
    [1300, 700],
    [900, 700],
  ] as const) {
    test(`at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/?screen=requests-next");
      await page.getByRole("row").nth(1).click();

      const panel = page.getByRole("complementary", { name: "Request details" });
      const action = panel.getByRole("button", { name: /^(Edit|Reschedule|Send now|Cancel|Delete)$/ }).first();
      await expect(action).toBeVisible();
      const box = await action.boundingBox();
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    });
  }
});

// Found in the real admin at phone width: every column had a width, so the fixed-layout table
// handed the space freed by hidden columns to the checkbox column — 325px of empty checkbox
// column, and the customer's name cut to "Redact…" in 86px.
test.describe("the customer column takes the space hidden columns free", () => {
  for (const width of [465, 700, 1280]) {
    test(`at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/?screen=requests-next");

      const widths = await page.evaluate(() => {
        const ths = [...document.querySelectorAll("table thead th")] as HTMLElement[];
        return {
          checkbox: ths[0].getBoundingClientRect().width,
          customer: ths.find((th) => th.textContent?.trim() === "Customer")!.getBoundingClientRect().width,
        };
      });
      expect(widths.checkbox, `checkbox column ${widths.checkbox}px`).toBeLessThan(60);
      expect(widths.customer, `customer column ${widths.customer}px`).toBeGreaterThan(200);
    });
  }
});
