import type { Page } from "@playwright/test";

/** Collects everything a page reports as wrong while a test drives it: uncaught exceptions
 *  and console errors. React reports hydration mismatches, invalid DOM nesting and removed
 *  APIs through console.error, so an empty list here is the evidence that a screen survived
 *  a dependency upgrade — not just that it painted something. */
export function collectProblems(page: Page): string[] {
  const problems: string[] = [];

  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console.error: ${message.text()}`);
  });

  return problems;
}

/** The harness publishes its own screen list, so a screen added to tools/preview/main.tsx is
 *  covered here without anyone remembering to add it to a test. */
export async function harnessScreens(page: Page): Promise<string[]> {
  await page.goto("/?screen=foundations");
  const list = await page.evaluate(() => document.documentElement.dataset.screens ?? "");
  return list.split(",").filter(Boolean);
}
