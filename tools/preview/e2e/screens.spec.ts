import { expect, test } from "@playwright/test";

import { collectProblems, harnessScreens } from "./support";

// Every screen the harness knows about must mount and stay quiet. This is the check that
// matters after a React or Polaris upgrade: the unit suite renders to static markup and never
// runs an effect, so a component that throws on mount, or a library calling an API React has
// removed, is invisible there and obvious here.
test("every harness screen renders without errors", async ({ page }) => {
  test.setTimeout(240_000);
  const screens = await harnessScreens(page);
  expect(screens.length).toBeGreaterThan(40);

  const failures: string[] = [];

  for (const screen of screens) {
    const screenPage = await page.context().newPage();
    const problems = collectProblems(screenPage);

    await screenPage.goto(`/?screen=${screen}`);
    await screenPage.waitForLoadState("networkidle");

    // The router's default error boundary replaces the whole page with this heading.
    if (await screenPage.getByText("Unexpected Application Error").count()) {
      problems.push("the route error boundary rendered instead of the screen");
    }
    if ((await screenPage.locator("#root > *").count()) === 0) {
      problems.push("nothing was rendered into #root");
    }

    for (const problem of problems) failures.push(`${screen}: ${problem}`);
    await screenPage.close();
  }

  expect(failures, failures.join("\n")).toEqual([]);
});
