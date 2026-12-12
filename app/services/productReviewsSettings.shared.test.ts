// The Product Reviews editor's settings: what a stored or posted value becomes, and that the
// defaults are exactly what the block showed before the editor existed.
import { describe, expect, it } from "vitest";

import {
  DEFAULT_PRODUCT_REVIEWS_SETTINGS,
  normalizeProductReviewsSettings,
  PRODUCT_REVIEWS_KEYS,
  storefrontProductReviewsSettings,
  THEME_EDITOR_SETTINGS,
} from "./productReviewsSettings.shared";
import { getDefaultWidgetSettings } from "./widget.shared";

describe("normalizeProductReviewsSettings", () => {
  it("reads nothing as the defaults", () => {
    expect(normalizeProductReviewsSettings(undefined)).toEqual(DEFAULT_PRODUCT_REVIEWS_SETTINGS);
    expect(normalizeProductReviewsSettings("nonsense")).toEqual(DEFAULT_PRODUCT_REVIEWS_SETTINGS);
  });

  // A row saved by the old builder holds these keys already; they must keep their values.
  it("keeps the review-list row's existing values and ignores every unrelated key", () => {
    const row = { ...getDefaultWidgetSettings("review-list"), showDate: false, showVerifiedBadge: false, layout: "grid" };
    const settings = normalizeProductReviewsSettings(row);

    expect(settings.showDate).toBe(false);
    expect(settings.showVerifiedBadge).toBe(false);
    expect(settings.layout).toBe("grid");
    expect(Object.keys(settings).sort()).toEqual([...PRODUCT_REVIEWS_KEYS].sort());
  });

  it("drops unknown choices and clamps numbers", () => {
    const settings = normalizeProductReviewsSettings({
      layout: "masonry",
      galleryAspect: "circle",
      galleryMaxItems: 500,
      reviewsPerPage: "0",
      defaultSort: "random",
      showGallery: "yes",
    });

    expect(settings).toMatchObject({
      layout: "list",
      galleryAspect: "square",
      galleryMaxItems: 24,
      reviewsPerPage: 1,
      defaultSort: "recent",
      showGallery: true,
    });
  });

  it("stores a heading trimmed and capped, and an empty one as none", () => {
    expect(normalizeProductReviewsSettings({ heading: "  What   customers say  " }).heading).toBe("What customers say");
    expect(normalizeProductReviewsSettings({ heading: "x".repeat(200) }).heading).toHaveLength(80);
    expect(normalizeProductReviewsSettings({ heading: "   " }).heading).toBeNull();
  });
});

describe("defaults match the block before the editor existed", () => {
  it("shows everything it showed, hides nothing, and adds no avatar", () => {
    const d = DEFAULT_PRODUCT_REVIEWS_SETTINGS;
    expect([d.showAverageRating, d.showReviewCount, d.showHistogram, d.showRecommendation, d.showAiSummary, d.showGallery]).toEqual([
      true, true, true, true, true, true,
    ]);
    expect([d.showTitle, d.showCardMedia, d.showHelpful, d.showReply, d.showFilters]).toEqual([true, true, true, true, true]);
    expect(d.showAvatar).toBe(false);
    expect([d.layout, d.density, d.defaultSort, d.reviewsPerPage, d.heading]).toEqual(["list", "comfortable", "recent", 10, null]);
  });

  it("lists theme-editor settings that are real keys", () => {
    for (const setting of THEME_EDITOR_SETTINGS) expect(PRODUCT_REVIEWS_KEYS).toContain(setting.key);
  });
});

describe("storefrontProductReviewsSettings", () => {
  it("shows a Free store the list layout whatever was saved", () => {
    expect(storefrontProductReviewsSettings({ layout: "carousel" }, false).layout).toBe("list");
    expect(storefrontProductReviewsSettings({ layout: "grid" }, true).layout).toBe("grid");
  });
});
