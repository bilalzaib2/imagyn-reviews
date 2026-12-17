/**
 * Screenshots of the real storefront widget code at phone, tablet and desktop widths, for
 * before/after design review. Every page loads the extension's own stylesheets and scripts; only
 * the app proxy's answers are fixtures. This is NOT production storefront verification.
 *
 *   node --import tsx tools/storefront-harness/shoot.ts <out-dir>
 */
import { mkdirSync, readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

import { chromium, type Page } from "@playwright/test";

import { DEFAULT_PRODUCT_REVIEWS_SETTINGS } from "../../app/services/productReviewsSettings.shared";
import { getDefaultWidgetSettings } from "../../app/services/widget.shared";
import { blockHtml } from "../preview/e2e/storefront-support";

const ROOT = resolve(process.cwd());
const OUT = resolve(process.argv[2] ?? "test-results/widget-shots");
const WIDTHS = { phone: 390, tablet: 820, desktop: 1280 } as const;

const TYPES: Record<string, string> = { ".css": "text/css", ".js": "application/javascript", ".svg": "image/svg+xml", ".html": "text/html", ".json": "application/json" };

const PHOTO = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><rect width="900" height="900" fill="${fill}"/></svg>`;
const media = (n: number, reviewId: string) => ({ id: `m${n}`, reviewId, type: "IMAGE", url: `/__media/${n}.svg`, thumbnailUrl: `/__media/${n}.svg` });

const REVIEWS = [
  {
    id: "r1",
    reviewerName: "Amelia Reyes",
    verifiedPurchase: true,
    rating: 5,
    title: "Exactly as described",
    content: "The glaze has a depth that photos don't capture. It survived the dishwasher for a month without dulling, and it is heavier than it looks in a reassuring way.",
    reply: null,
    media: [media(1, "r1"), media(2, "r1")],
  },
  {
    id: "r2",
    reviewerName: "Jonas Becker",
    verifiedPurchase: false,
    rating: 4,
    title: "Sturdy, slightly smaller than expected",
    content: "Holds everything I need. It is a little smaller than I pictured, so check the dimensions before ordering.",
    reply: "Thank you, Jonas. We've added a size guide to the product page.",
    media: [],
  },
  {
    id: "r3",
    reviewerName: "Priya N.",
    verifiedPurchase: true,
    rating: 5,
    title: "",
    content:
      "Bought these for a dinner party and they were the thing everyone commented on. Washing has not dulled them at all after a month of regular use, which is more than I can say for the last set I owned, and I am fussy about this sort of thing. I would buy them again without a second thought, and I already have for my sister.",
    reply: null,
    media: [media(3, "r3")],
  },
].map((review) => ({
  ...review,
  rewarded: false,
  createdAt: "2026-11-01T00:00:00.000Z",
  repliedAt: review.reply ? "2026-11-02T00:00:00.000Z" : null,
  helpfulCount: 2,
  notHelpfulCount: 0,
  myVote: null,
}));

async function serve(page: Page) {
  await page.route("**/__assets/*", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    return route.fulfill({ contentType: TYPES[extname(name)] ?? "text/plain", body: readFileSync(join(ROOT, "extensions/imagyn-review-widgets/assets", name)) });
  });
  await page.route("**/__media/*", (route) => {
    const index = Number((new URL(route.request().url()).pathname.split("/").pop() ?? "").split(".")[0]) - 1;
    const fills = ["#c8d6cf", "#d8cfc4", "#cdd3dc", "#e2d9c9", "#c9d1c3"];
    return route.fulfill({ contentType: "image/svg+xml", body: PHOTO(fills[Math.max(0, index) % fills.length]) });
  });
  // The repository's own harness pages and their files, by path.
  await page.route(/\/(extensions|tools)\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ contentType: TYPES[extname(path)] ?? "text/plain", body: readFileSync(join(ROOT, decodeURIComponent(path))) });
  });
}

async function productReviews(page: Page) {
  const settings = { ...getDefaultWidgetSettings("review-list"), ...DEFAULT_PRODUCT_REVIEWS_SETTINGS };
  await page.route("**/__storefront/product", (route) => route.fulfill({ contentType: "text/html", body: blockHtml() }));
  await page.route("**/apps/reviews?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        summary: { averageRating: 4.7, totalReviews: 3, ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 } },
        widget: { type: "review-list", settings },
        permissions: { canUseAdvancedLayout: true },
        branding: { poweredBy: true },
        pagination: { offset: 0, total: 3, hasMore: false, sort: "recent", filter: "" },
        questions: { enabled: false, total: 0 },
        reviewForm: { policy: "everyone", confirmsEmail: false },
        appearance: null,
        aiSummary: { summary: "Customers praise the glaze and the weight of the plate, and say it holds up in the dishwasher. A few found it smaller than pictured.", recommendation: "Check the dimensions before ordering." },
        customization: {},
        gallery: REVIEWS.flatMap((review) => review.media),
        reviews: REVIEWS,
      }),
    }),
  );
  await page.goto("http://harness.local/__storefront/product");
  await page.locator(".imagyn-review-card").first().waitFor();
}

const PAGES: Record<string, (page: Page) => Promise<void>> = {
  "product-reviews": productReviews,
  "review-carousel": async (page) => {
    await page.goto("http://harness.local/tools/storefront-harness/index.html");
    await page.locator(".imagyn-carousel__slide, .imagyn-review-card").first().waitFor();
  },
  "trust-badge": async (page) => {
    await page.goto("http://harness.local/tools/storefront-harness/trust.html");
    await page.waitForTimeout(600);
  },
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, open] of Object.entries(PAGES)) {
    for (const [label, width] of Object.entries(WIDTHS)) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
      await serve(page);
      await open(page);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(OUT, `${name}-${label}.png`), fullPage: true });
      await page.close();
    }
  }
  await browser.close();
  console.log(`Wrote screenshots to ${OUT}`);
}

void main();
