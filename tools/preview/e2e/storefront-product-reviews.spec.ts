import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { DEFAULT_PRODUCT_REVIEWS_SETTINGS, type ProductReviewsSettings } from "../../../app/services/productReviewsSettings.shared";
import { getDefaultWidgetSettings } from "../../../app/services/widget.shared";
import { blockHtml, serveExtensionAssets } from "./storefront-support";
import { collectProblems } from "./support";

// Widgets → Product Reviews: every setting the editor saves, as the real storefront script
// renders it. The page is the block's own Liquid with the real stylesheets and scripts; the app
// proxy answers from fixtures carrying the settings under test.

const PHOTO = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="${fill}"/></svg>`;

const GALLERY = [
  { id: "m1", reviewId: "r1", type: "IMAGE", url: "/__media/1.svg", thumbnailUrl: "/__media/1.svg" },
  { id: "m2", reviewId: "r1", type: "IMAGE", url: "/__media/2.svg", thumbnailUrl: "/__media/2.svg" },
  { id: "m3", reviewId: "r2", type: "VIDEO", url: "/__media/clip.mp4", thumbnailUrl: null },
  { id: "m4", reviewId: "r2", type: "IMAGE", url: "/__media/missing.jpg", thumbnailUrl: "/__media/missing.jpg" },
  { id: "m5", reviewId: "r3", type: "IMAGE", url: "/__media/3.svg", thumbnailUrl: "/__media/3.svg" },
  { id: "m6", reviewId: "r3", type: "IMAGE", url: "/__media/4.svg", thumbnailUrl: "/__media/4.svg" },
  { id: "m7", reviewId: "r3", type: "IMAGE", url: "/__media/5.svg", thumbnailUrl: "/__media/5.svg" },
];

const REVIEWS = [
  { id: "r1", reviewerName: "Amelia Reyes", verifiedPurchase: true, rating: 5, title: "Exactly as described", content: "Better than I expected.", reply: null, media: [GALLERY[0], GALLERY[1]] },
  { id: "r2", reviewerName: "Jonas", verifiedPurchase: false, rating: 4, title: "Sturdy", content: "Holds everything.", reply: "Thank you, Jonas.", media: [] },
].map((review) => ({
  ...review,
  rewarded: false,
  createdAt: "2026-11-01T00:00:00.000Z",
  repliedAt: review.reply ? "2026-11-02T00:00:00.000Z" : null,
  helpfulCount: 2,
  notHelpfulCount: 0,
  myVote: null,
}));

interface Options {
  settings?: Partial<ProductReviewsSettings>;
  attributes?: string;
  gallery?: unknown[];
  poweredBy?: boolean;
}

async function openProduct(page: Page, options: Options = {}) {
  const requests: string[] = [];
  const settings = { ...getDefaultWidgetSettings("review-list"), ...DEFAULT_PRODUCT_REVIEWS_SETTINGS, ...options.settings };
  await page.route("**/__storefront/product", (route) => route.fulfill({ contentType: "text/html", body: blockHtml(options.attributes) }));
  await serveExtensionAssets(page);
  await page.route("**/__media/*", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    const fills = ["#c8d6cf", "#d8cfc4", "#cdd3dc", "#e2d9c9", "#c9d1c3"];
    const index = Number(name.split(".")[0]) - 1;
    if (!name.endsWith(".svg") || Number.isNaN(index)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: "image/svg+xml", body: PHOTO(fills[index % fills.length]) });
  });
  await page.route("**/apps/reviews?**", (route) => {
    const url = new URL(route.request().url());
    requests.push(url.search);
    const sort = url.searchParams.get("sort") || settings.defaultSort;
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        summary: { averageRating: 4.5, totalReviews: 2, ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } },
        widget: { type: "review-list", settings },
        permissions: { canUseAdvancedLayout: true },
        branding: { poweredBy: options.poweredBy ?? false },
        pagination: { offset: 0, total: 2, hasMore: false, sort, filter: "" },
        questions: { enabled: false, total: 0 },
        reviewForm: { policy: "everyone", confirmsEmail: false },
        appearance: null,
        aiSummary: null,
        customization: {},
        gallery: options.gallery ?? GALLERY,
        reviews: REVIEWS,
      }),
    });
  });
  await page.goto("/__storefront/product");
  await expect(page.locator(".imagyn-review-card").first()).toBeVisible();
  return requests;
}

const heading = (page: Page) => page.locator(".imagyn-ratings-section__heading");
const tiles = (page: Page) => page.locator(".imagyn-media-gallery__item");

test.describe("defaults", () => {
  test("look as the block always has: summary, photos, full cards, filters, no avatars", async ({ page }) => {
    const problems = collectProblems(page);
    // Without the deliberately missing photo, whose 404 the browser reports as a console error.
    await openProduct(page, { gallery: GALLERY.filter((item) => item.id !== "m4") });

    await expect(heading(page)).toHaveText("Ratings & Reviews");
    await expect(page.locator(".imagyn-histogram, [class*='histogram']").first()).toBeVisible();
    await expect(page.locator(".imagyn-summary__recommend")).toHaveText("100% of customers recommend this product");
    await expect(page.locator(".imagyn-media-gallery--strip.imagyn-media-gallery--aspect-square")).toBeVisible();
    await expect(page.locator(".imagyn-review-card__title").first()).toHaveText("Exactly as described");
    await expect(page.locator(".imagyn-review-card__helpful").first()).toBeVisible();
    await expect(page.locator(".imagyn-review-card__reply")).toContainText("Thank you, Jonas.");
    await expect(page.locator(".imagyn-review-card__avatar")).toHaveCount(0);
    await expect(page.locator("[data-imagyn-sort-select]")).toHaveValue("recent");
    expect(problems, problems.join("\n")).toEqual([]);
  });
});

test.describe("Powered by Imagyn Reviews", () => {
  test("shows once, under the reviews, linking to Imagyn Reviews in a new tab", async ({ page }) => {
    await openProduct(page, { poweredBy: true });
    const badge = page.locator("[data-imagyn-powered-by]");
    await expect(badge).toHaveCount(1);
    await expect(badge).toHaveText("Powered by Imagyn Reviews");
    await expect(badge.getByRole("link")).toHaveAttribute("target", "_blank");
    // Never inside a review card.
    await expect(page.locator(".imagyn-review-card [data-imagyn-powered-by]")).toHaveCount(0);
    // After the list, in the Reviews panel.
    expect(await badge.evaluate((el) => el.parentElement?.getAttribute("data-imagyn-qa-panel"))).toBe("reviews");
  });

  test("is absent when the store does not show it", async ({ page }) => {
    await openProduct(page);
    await expect(page.locator("[data-imagyn-powered-by]")).toHaveCount(0);
  });

  test("a phone reads score, breakdown, then one full-width Write a review", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openProduct(page);
    const score = await page.locator(".imagyn-summary__hero").boundingBox();
    const write = await page.locator(".imagyn-summary__quickbar-write").boundingBox();
    const list = await page.locator(".imagyn-reviews").boundingBox();
    expect(score && write && write.y > score.y).toBe(true);
    // Full width of the widget's content box.
    expect(write && list && write.width > list.width - 40).toBe(true);
  });
});

test.describe("header", () => {
  test("hides the breakdown and the recommendation, for sighted and screen-reader users alike", async ({ page }) => {
    await openProduct(page, { settings: { showHistogram: false, showRecommendation: false } });

    await expect(page.locator("[data-imagyn-summary] [data-target-fill]")).toHaveCount(0);
    await expect(page.locator("[data-imagyn-summary]")).not.toContainText("recommend");
    await expect(page.locator(".imagyn-summary__rating")).toHaveText("4.5");
  });

  test("the app's heading replaces the default one", async ({ page }) => {
    await openProduct(page, { settings: { heading: "What customers say" } });
    await expect(heading(page)).toHaveText("What customers say");
  });

  test("a heading changed in the theme editor wins over the app's", async ({ page }) => {
    await openProduct(page, { settings: { heading: "What customers say" }, attributes: "data-theme-heading" });
    await expect(heading(page)).toHaveText("Ratings & Reviews");
  });
});

test.describe("customer photos", () => {
  test("grid, portrait, large; a set number first, then Show all with focus on what appeared", async ({ page }) => {
    await openProduct(page, { settings: { galleryLayout: "grid", galleryAspect: "portrait", galleryThumbSize: "large", galleryMaxItems: 4 } });

    await expect(page.locator(".imagyn-media-gallery--grid.imagyn-media-gallery--aspect-portrait.imagyn-media-gallery--size-large")).toBeVisible();
    // Four shown, of which one is a photo whose file is gone: it is removed, not shown broken.
    await expect(tiles(page)).toHaveCount(3);
    await expect(page.locator(".imagyn-media-gallery__count")).toHaveText("7");

    const more = page.getByRole("button", { name: "Show all 7" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(tiles(page)).toHaveCount(6);
    await expect(page.locator('[data-media-index="4"]')).toBeFocused();
    await expect(page.getByRole("button", { name: "Show fewer" })).toHaveAttribute("aria-expanded", "true");

    // Portrait tiles really are portrait, and photos are cropped, never stretched.
    const box = await tiles(page).first().boundingBox();
    expect(box!.height / box!.width).toBeCloseTo(1.25, 1);
    expect(await page.locator(".imagyn-media-gallery__image").first().evaluate((img) => getComputedStyle(img).objectFit)).toBe("cover");
  });

  test("a video without a poster shows a plain tile with the play mark, labelled as a video", async ({ page }) => {
    await openProduct(page);
    const video = page.getByRole("button", { name: "View video 3 of 7" });
    await expect(video.locator(".imagyn-media-poster")).toBeVisible();
    await expect(video.locator("img")).toHaveCount(0);
    await expect(video.locator(".imagyn-media-play")).toBeVisible();
    await expect(page.getByText("Customer photos and videos")).toBeVisible();
  });

  test("the viewer opens from a photo, closes on Escape and returns focus", async ({ page }) => {
    await openProduct(page);
    const first = tiles(page).first();
    await first.click();
    await expect(page.getByRole("dialog", { name: "Media viewer" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Media viewer" })).toBeHidden();
    await expect(first).toBeFocused();
  });

  test("switched off, or with nothing published, there is no gallery at all", async ({ page }) => {
    await openProduct(page, { settings: { showGallery: false } });
    await expect(page.locator(".imagyn-media-gallery")).toHaveCount(0);
  });

  test("a gallery whose every photo is broken disappears", async ({ page }) => {
    await openProduct(page, { gallery: [GALLERY[3]] });
    await expect(page.locator(".imagyn-media-gallery")).toHaveCount(0);
  });
});

test.describe("review cards", () => {
  test("initials, no title, no media, no helpful row, no reply, compact spacing", async ({ page }) => {
    await openProduct(page, {
      settings: { showAvatar: true, showTitle: false, showCardMedia: false, showHelpful: false, showReply: false, density: "compact" },
    });

    await expect(page.locator(".imagyn-review-card__avatar").first()).toHaveText("AR");
    await expect(page.locator(".imagyn-review-card__avatar").nth(1)).toHaveText("J");
    await expect(page.locator(".imagyn-review-card__title")).toHaveCount(0);
    await expect(page.locator(".imagyn-review-media")).toHaveCount(0);
    await expect(page.locator(".imagyn-review-card__helpful")).toHaveCount(0);
    await expect(page.locator(".imagyn-review-card__reply")).toHaveCount(0);
    await expect(page.locator(".imagyn-reviews")).toHaveClass(/imagyn-reviews--compact/);
  });
});

test.describe("sorting and filters", () => {
  test("opens on the merchant's default sort, asked of the server rather than assumed", async ({ page }) => {
    const requests = await openProduct(page, { settings: { defaultSort: "helpful" } });

    expect(new URLSearchParams(requests[0]).get("sort")).toBe("");
    await expect(page.locator("[data-imagyn-sort-select]")).toHaveValue("helpful");
  });

  test("filters can be hidden", async ({ page }) => {
    await openProduct(page, { settings: { showFilters: false } });
    await expect(page.locator("[data-imagyn-sort-select]")).toHaveCount(0);
  });
});

// The block's own colour and text-size settings in the theme editor have never applied (Brand
// Studio's tokens win in every rule). Applying them now would change live stores that set them
// long ago — one sets 10px text — so they stay unapplied, and the editor says so.
test("theme-editor colours stay unapplied, as they always have been", async ({ page }) => {
  await openProduct(page, { attributes: 'data-star-color="#c0392b"' });
  const color = await page.locator(".imagyn-review-card__stars").first().evaluate((el) => getComputedStyle(el).color);
  expect(color).not.toBe("rgb(192, 57, 43)");
});

// A theme that shrinks the root font size must not shrink the breakdown (version 118 sized it in
// rem, and a live store's 62.5% root made its bars a stub).
test("the breakdown keeps a usable width on a theme with a small root font size", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProduct(page);
  await page.addStyleTag({ content: "html { font-size: 62.5%; }" });
  const width = await page.locator(".imagyn-summary__hero > :last-child").evaluate((el) => el.getBoundingClientRect().width);
  expect(width).toBeGreaterThan(360);
});

for (const width of [320, 390, 768, 1280]) {
  test(`fits ${width}px with the grid gallery and avatars, and passes axe`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openProduct(page, { settings: { galleryLayout: "grid", showAvatar: true } });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);

    const results = await new AxeBuilder({ page }).include(".imagyn-reviews").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);
    expect(blocking, blocking.join("\n")).toEqual([]);
  });
}
