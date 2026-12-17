import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

// The Product Reviews block as a theme renders it, for storefront browser tests: built from the
// block's own Liquid (blocks/star_rating.liquid) with the real extension stylesheets and scripts.
// Tests answer the app proxy themselves.

// Playwright runs from the repository root (playwright.config.ts).
const EXTENSION = resolve(process.cwd(), "extensions/imagyn-review-widgets");
const LIQUID = readFileSync(`${EXTENSION}/blocks/star_rating.liquid`, "utf8");

/** The block's markup with Liquid removed: every `{% if %}` attribute (all of them "changed from
 *  default" overrides) dropped, the two ids it needs filled in, and its assets loaded. */
export function blockHtml(attributes = ""): string {
  const stylesheets = [...LIQUID.matchAll(/\{\{ '([^']+\.css)' \| asset_url \| stylesheet_tag \}\}/g)].map((m) => m[1]);
  const scripts = [...LIQUID.matchAll(/<script src="\{\{ '([^']+\.js)' \| asset_url \}\}" defer><\/script>/g)].map((m) => m[1]);
  const start = LIQUID.indexOf('<div class="imagyn-ratings-section');
  // The block's markup ends where its JSON-LD comment begins.
  const end = LIQUID.lastIndexOf("{% comment %}", LIQUID.indexOf("Server-rendered JSON-LD"));
  const markup = LIQUID.slice(start, end)
    .replace(/\{% comment %\}[\s\S]*?\{% endcomment %\}/g, "")
    .replace(/\{% render [^%]*%\}/g, "")
    .replace(/\{% if [\s\S]*?\{% endif %\}/g, "")
    .replace(/\{\{ block\.id \}\}/g, "b1")
    .replace(/\{\{ product\.id \}\}/g, "7797228798035")
    .replace("data-imagyn-reviews\n", `data-imagyn-reviews ${attributes}\n`)
    .replace(/\{\{[^}]*\}\}/g, "Ratings & Reviews");
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Product</title><style>body{margin:0;font-family:Helvetica,Arial,sans-serif;color:#1e1f1c}main{max-width:1100px;margin:0 auto;padding:24px 16px}</style>' +
    stylesheets.map((name) => `<link rel="stylesheet" href="/__assets/${name}">`).join("") +
    "</head><body><main><h1>Stoneware Mug</h1>" +
    markup +
    "</main>" +
    scripts.map((name) => `<script src="/__assets/${name}" defer></script>`).join("") +
    "</body></html>"
  );
}


/** Serves the extension's assets at /__assets/<name>. */
export async function serveExtensionAssets(page: Page) {
  await page.route("**/__assets/*", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    return route.fulfill({
      contentType: name.endsWith(".css") ? "text/css" : name.endsWith(".svg") ? "image/svg+xml" : "application/javascript",
      body: readFileSync(`${EXTENSION}/assets/${name}`),
    });
  });
}
