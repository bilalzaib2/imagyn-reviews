import { defineConfig, devices } from "@playwright/test";

// Browser checks against the design-review harness (tools/preview): the real screens, with
// the real stylesheets, on fixture data, served from localhost. Nothing here touches Shopify,
// a database or any deployed environment — which is exactly why it can run on every change.
//
// What this does NOT cover: loaders, actions, App Bridge and the embedded admin. Actions are
// covered by the *.actionContract tests; the embedded admin needs a real Shopify session and
// is verified separately.
const PORT = 5199;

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
    command: "npx vite --config tools/preview/vite.config.ts",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
