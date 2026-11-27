import { defineConfig, devices } from "@playwright/test";

// Browser checks against the design-review harness (tools/preview): the real screens, with
// the real stylesheets, on fixture data, served from localhost. Nothing here touches Shopify,
// a database or any deployed environment — which is exactly why it can run on every change.
//
// What this does NOT cover: loaders, actions, App Bridge and the embedded admin. Actions are
// covered by the *.actionContract tests; the embedded admin needs a real Shopify session and
// is verified separately.

// PREVIEW_PORT moves the harness off 5199 when something else holds it — a harness from a
// sibling checkout, say — rather than failing the run or killing a server this suite does not own.
const PORT = Number(process.env.PREVIEW_PORT ?? 5199);

export default defineConfig({
  testDir: "tools/preview/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: `npx vite --config tools/preview/vite.config.ts --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Never reuse. A harness server left running from an earlier session kept serving the code
    // it started with, and a run of the suite passed against that stale code. With this off, a
    // leftover server fails the run with "port already in use" instead of hiding the problem.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
