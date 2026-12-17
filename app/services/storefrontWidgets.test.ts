import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_STOREFRONT_WIDGETS,
  normalizeStorefrontWidgets,
} from "./storefrontWidgets.shared";
import { STOREFRONT_WIDGET_SECTIONS } from "../components/widgets/StorefrontWidgetsScreen";

/**
 * The widget parity work (docs/WIDGET_PARITY_SPEC.md). Normalization is tested directly; the
 * storefront side is asserted on the shipped extension files, as carouselStorefront.test.ts
 * does — the extension is ES5 loaded by Shopify. Rendered behaviour was verified in a browser on
 * the test store and in tools/storefront-harness.
 */
const ROOT = process.cwd();
const ASSETS = join(ROOT, "extensions", "imagyn-review-widgets", "assets");
const BLOCKS = join(ROOT, "extensions", "imagyn-review-widgets", "blocks");
const read = (...parts: string[]) => readFileSync(join(...parts), "utf8");

describe("normalizeStorefrontWidgets", () => {
  it("returns the defaults for nothing saved", () => {
    expect(normalizeStorefrontWidgets(undefined)).toEqual(DEFAULT_STOREFRONT_WIDGETS);
    expect(normalizeStorefrontWidgets("nonsense")).toEqual(DEFAULT_STOREFRONT_WIDGETS);
  });

  it("defaults reproduce what every block rendered before these settings existed", () => {
    expect(DEFAULT_STOREFRONT_WIDGETS.trustBadge.design).toBe("pill");
    expect(DEFAULT_STOREFRONT_WIDGETS.collectionBadge.alignment).toBe("center");
    expect(DEFAULT_STOREFRONT_WIDGETS.productAiSummary).toEqual({ showHeading: true, alignment: "center", showInsights: false });
    expect(DEFAULT_STOREFRONT_WIDGETS.ratingBadge).toEqual({ size: "standard", alignment: "left", showCount: true, showWriteButton: true });
  });

  it("clamps enums, rejects malformed colours and keeps valid values", () => {
    const result = normalizeStorefrontWidgets({
      trustBadge: { design: "seal", size: "huge", sealColor: "#1F3A34", starColor: "red; background:url(x)" },
      collectionBadge: { alignment: "auto", showCount: "yes" },
      storeAiSummary: { showInsights: true, alignment: "justify" },
    });
    expect(result.trustBadge.design).toBe("seal");
    expect(result.trustBadge.size).toBe("standard");
    expect(result.trustBadge.sealColor).toBe("#1f3a34");
    expect(result.trustBadge.starColor).toBeNull();
    expect(result.collectionBadge.alignment).toBe("auto");
    expect(result.collectionBadge.showCount).toBe(true);
    expect(result.storeAiSummary).toEqual({ showHeading: true, alignment: "center", showInsights: true });
  });

  it("every setting has a control in the app, and every control a setting", () => {
    for (const section of STOREFRONT_WIDGET_SECTIONS) {
      const keys = Object.keys(DEFAULT_STOREFRONT_WIDGETS[section.key]).sort();
      expect(section.controls.map((control) => control.key).sort(), section.key).toEqual(keys);
    }
  });
});

describe("the storefront endpoints send the saved settings", () => {
  it.each([
    ["api.reviews.tsx", "ratingBadge: customization.ratingBadge"],
    ["api.reviews.tsx", "productAiSummary: customization.productAiSummary"],
    ["api.reviews.trust.tsx", "customization: { trustBadge: customization.trustBadge }"],
    ["api.reviews.batch.tsx", "customization: { collectionBadge: customization.collectionBadge }"],
    ["api.reviews.store-ai-summary.tsx", "customization: { storeAiSummary: customization.storeAiSummary }"],
  ])("%s", (file, expected) => {
    expect(read(ROOT, "app", "routes", file)).toContain(expected);
  });

  it("the AI summaries carry their stored Loved / Could improve lists", () => {
    expect(read(ROOT, "app", "routes", "api.reviews.tsx")).toContain("positives: aiSummary.positives");
    expect(read(ROOT, "app", "routes", "api.reviews.store-ai-summary.tsx")).toContain("negatives: storeAiSummary.negatives");
  });

  it("each script reads its slice", () => {
    expect(read(ASSETS, "rating-badge.js")).toContain("data.customization && data.customization.ratingBadge");
    expect(read(ASSETS, "collection-rating-badges.js")).toContain("data.customization && data.customization.collectionBadge");
    expect(read(ASSETS, "ai-review-summary.js")).toContain("data.customization && data.customization.productAiSummary");
    expect(read(ASSETS, "store-ai-summary.js")).toContain("data.customization && data.customization.storeAiSummary");
  });
});

describe("AI summary insights", () => {
  const shared = read(ASSETS, "imagyn-appearance.js");

  it("render only lists that exist, never placeholder insight", () => {
    expect(shared).toMatch(/if \(!items \|\| !items\.length\) return "";/);
    expect(shared).toContain('return body ? \'<div class="imagyn-ai-insights">\' + body + "</div>" : "";');
  });

  it("are opt-in per block", () => {
    for (const file of ["ai-review-summary.js", "store-ai-summary.js"]) {
      expect(read(ASSETS, file)).toMatch(/if \(look\.showInsights\) \{\s*html \+= window\.ImagynShared\.renderAiInsights/);
    }
  });
});

describe("Product Reviews", () => {
  const js = read(ASSETS, "reviews-widget.js");
  const liquid = read(BLOCKS, "star_rating.liquid");

  it("labels histogram rows with stars, from the shared renderer", () => {
    expect(js).toContain("window.ImagynShared.renderHistogram(ratingCounts, { starLabels: true })");
  });

  it("does not repeat the AI summary when the standalone block is on the page", () => {
    // Same rule for the store-level pair (Store Reviews + Store AI Summary).
    expect(read(ASSETS, "store-reviews.js")).toContain('visibility.aiSummary && !standaloneSummary ? renderAiSummary');
    expect(js).toContain('document.querySelector("[data-imagyn-ai-summary-block]")');
    expect(js).toContain('s.showAiSummary !== false && !standaloneSummary ? renderAiSummary(aiSummary) : ""');
  });

  it("honours the saved reviewer-name and date settings", () => {
    expect(js).toContain("s.showReviewerName !== false");
    expect(js).toContain("s.showDate !== false");
  });

  it("emits Theme Editor settings only when changed, so the app's saved settings apply", () => {
    for (const [id, defaultValue] of [
      ["border_radius", "20"],
      ["heading_size", "20"],
      ["body_size", "14"],
      ["reviews_per_page", "10"],
      ["layout", "'list'"],
    ]) {
      expect(liquid).toContain(`{% if block.settings.${id} != ${defaultValue} %}`);
    }
    // An untouched block still pages at the block's default of 10, not every review.
    expect(js).toContain("var pageSize = s.reviewsPerPage > 0 ? s.reviewsPerPage : 10;");
  });
});

describe("one Verified Buyer mark everywhere", () => {
  it("review cards use the shared helper", () => {
    expect(read(ASSETS, "reviews-widget.js")).toContain("window.ImagynShared.renderVerifiedBuyer()");
    expect(read(ASSETS, "review-carousel.js")).toContain("window.ImagynShared.renderVerifiedBuyer()");
  });

  it("the drawer and the video carousel draw the same shared seal and say Verified Buyer", () => {
    const floating = read(ASSETS, "floating-reviews.js");
    const video = read(ASSETS, "video-reviews-carousel.js");
    expect(floating).toContain('window.ImagynShared.verifiedIcon("imagyn-floating-reviews__verified-icon")');
    expect(floating).toContain('verifiedIcon() + "Verified Buyer</span>"');
    expect(video).toContain('window.ImagynShared.verifiedIcon("imagyn-vcarousel__verified-icon")');
    expect(video).toContain('"Verified Buyer</span>"');
    // No widget keeps a private copy of the mark.
    expect(floating).not.toContain("<circle");
    expect(video).not.toContain('<circle cx="10"');
  });

  it("Store Reviews no longer shows an unlabelled emblem or calls product reviews store reviews", () => {
    const store = read(ASSETS, "store-reviews.js");
    expect(store).not.toContain("IMAGYN_ICON");
    expect(store).not.toContain('" store reviews"');
  });
});

describe("phones", () => {
  it("the floating tab moves out of the way at the end of the page", () => {
    expect(read(ASSETS, "floating-reviews.js")).toContain("tuckAtPageEnd(tab);");
    expect(read(ASSETS, "imagyn-component-floating-reviews.css")).toContain(".imagyn-floating-reviews__tab--tucked");
  });

  it("touch targets reach 44px", () => {
    expect(read(ASSETS, "imagyn-component-carousel.css")).toMatch(/\.imagyn-carousel__nav::after \{\s*content: "";\s*position: absolute;\s*inset: -4px;/);
    expect(read(ASSETS, "imagyn-component-summary.css")).toMatch(/@media \(pointer: coarse\) \{\s*\.imagyn-summary__quickbar-write \{\s*min-height: 44px;/);
  });

  // Each video card's visually hidden rating text is position: absolute. Without a positioned
  // card it resolved against the page, escaped the viewport's scroll clip, and a 390px
  // storefront scrolled sideways to 731px.
  it("the video carousel's cards contain their absolutely positioned text", () => {
    expect(read(ASSETS, "video-reviews-carousel.js")).toContain('<span class="imagyn-visually-hidden">');
    expect(read(ASSETS, "imagyn-component-video-carousel.css")).toMatch(/\.imagyn-vcarousel__card \{\s*position: relative;/);
  });
});

describe("section headings share one scale", () => {
  it.each([
    "imagyn-component-ratings-section.css",
    "imagyn-component-carousel.css",
    "imagyn-component-store-reviews.css",
    "imagyn-component-video-carousel.css",
  ])("%s", (file) => {
    const css = read(ASSETS, file);
    expect(css).toContain("font-family: var(--imagyn-section-heading-family, inherit);");
    expect(css).toContain("font-size: var(--imagyn-section-heading-size, 26px);");
  });
});

describe("hidden means hidden", () => {
  // Each of these had a display rule that beat the [hidden] attribute: the video error panel
  // covered every card, and the closed review drawer stayed reachable by keyboard off-screen.
  it.each([
    ["imagyn-component-video-carousel.css", ".imagyn-vcarousel__media-error[hidden]"],
    ["imagyn-component-floating-reviews.css", ".imagyn-floating-reviews__panel[hidden]"],
    ["imagyn-component-floating-reviews.css", ".imagyn-floating-reviews__overlay[hidden]"],
  ])("%s %s", (file, selector) => {
    const css = read(ASSETS, file);
    const escaped = selector.replace(/[.[\]]/g, "\\$&");
    expect(css).toMatch(new RegExp(`${escaped}[^{]*\\{\\s*display: none;`));
  });
});

describe("no unsupported Verified claims", () => {
  it("the carousel's store-wide summary has no Verified badge", () => {
    expect(read(ASSETS, "review-carousel.js")).not.toContain("imagyn-carousel__summary-badge");
    expect(read(ROOT, "app", "routes", "widget-preview.carousel.tsx")).not.toContain("summary-badge-label");
    expect(read(ROOT, "app", "routes", "appearance-preview.tsx")).not.toContain("summary-badge-label");
  });
});

describe("accessibility details found on the live test storefront", () => {
  it("the video carousel's list holds list items and its rating is spoken without aria-label on a <p>", () => {
    const js = read(ASSETS, "video-reviews-carousel.js");
    expect(js).toContain("'<li class=\"imagyn-vcarousel__slide\">'");
    expect(js).not.toMatch(/imagyn-vcarousel__rating" aria-label/);
  });

  // WCAG 2.5.3: an aria-label replaced the visible count, so the button's name did not contain
  // what a sighted voice-control user sees. The name is now hidden action text plus the count.
  it("the helpful-vote buttons' names include their visible count", () => {
    const js = read(ASSETS, "reviews-widget.js");
    expect(js).not.toContain('aria-label="Mark this review as helpful"');
    expect(js).not.toContain('aria-label="Mark this review as not helpful"');
    expect(js).toContain(`'<span class="imagyn-visually-hidden">Mark this review as helpful, </span>' +
      '<span data-helpful-count="HELPFUL">'`);
    expect(js).toContain(`'<span class="imagyn-visually-hidden">Mark this review as not helpful, </span>' +
      '<span data-helpful-count="NOT_HELPFUL">'`);
    expect(read(ASSETS, "imagyn-component-review-card.css")).toMatch(/\.imagyn-review-card__helpful-btn \{\s*position: relative;/);
  });

  it("the video carousel jumps with Home and End only from the viewport, so a focused video still seeks", () => {
    expect(read(ASSETS, "video-reviews-carousel.js")).toContain('(event.key === "Home" || event.key === "End") && event.target === viewport');
  });

  // pageCount was only measured inside renderDots, so with dots off the arrows could not move.
  it("the video carousel measures its pages before every arrow or key press", () => {
    const js = read(ASSETS, "video-reviews-carousel.js");
    expect(js).toMatch(/viewport\.addEventListener\("keydown", function \(event\) \{\s*recalcPages\(\);/);
    expect(js).toMatch(/if \(!button\) return;\s*recalcPages\(\);/);
  });

  it("the drawer's scrolling body is focusable and named", () => {
    expect(read(ASSETS, "floating-reviews.js")).toContain('imagyn-floating-reviews__body" tabindex="0" role="region" aria-label="Reviews"');
  });

  it("muted text keeps AA contrast on themes whose text is already translucent", () => {
    expect(read(ASSETS, "imagyn-tokens.css")).toContain("--imagyn-color-text-muted-opacity: 0.8;");
  });
});

describe("Store Reviews, Floating Reviews and the Video Carousel follow the app", () => {
  it.each([
    ["api.reviews.store.tsx", "customization: { storeReviews: customization.storeReviews }"],
    ["api.reviews.floating.tsx", "customization: { floatingReviews },"],
    ["api.reviews.video-carousel.tsx", "customization: { videoCarousel: customization.videoCarousel },"],
  ])("%s sends its saved settings", (file, expected) => {
    expect(read(ROOT, "app", "routes", file)).toContain(expected);
  });

  it.each([
    ["store-reviews.js", 'setting(container, "data-show-distribution", saved.showDistribution, true)'],
    ["floating-reviews.js", 'setting(container, "data-position", s.position, "right")'],
    ["video-reviews-carousel.js", 'root.setAttribute("data-color-scheme", setting(root, "data-color-scheme", saved.colorScheme, "inherit"));'],
  ])("%s resolves Theme Editor value, then the app's, then the default", (file, expected) => {
    expect(read(ASSETS, file)).toContain(expected);
  });

  it.each([
    ["store_reviews.liquid", "{% if block.settings.show_distribution != true %}data-show-distribution=\"false\"{% endif %}"],
    ["floating_reviews.liquid", "{% if block.settings.position != 'right' %}data-position="],
    ["video_reviews_carousel.liquid", "{% if block.settings.color_scheme != 'inherit' %}data-color-scheme="],
  ])("%s emits a setting only when changed from its default", (file, expected) => {
    expect(read(BLOCKS, file)).toContain(expected);
  });

  it("the resolver reads booleans and numbers by the default's type", () => {
    const shared = read(ASSETS, "imagyn-appearance.js");
    expect(shared).toContain('if (typeof fallback === "boolean") return explicit !== "false";');
    expect(shared).toContain("if (explicit === null || explicit === \"\") return base;");
  });

  it("a DOMContentLoaded listener never hands init the Event as its scope", () => {
    for (const file of ["store-reviews.js", "floating-reviews.js"]) {
      expect(read(ASSETS, file)).not.toContain('addEventListener("DOMContentLoaded", init)');
    }
  });
});

describe("the preview frame can load everything it asks for", () => {
  it("every stylesheet and script it references is copied for the admin", () => {
    const frame = read(ROOT, "app", "routes", "widget-preview.storefront.tsx");
    const copied = read(ROOT, "scripts", "copy-preview-assets.mjs");
    const referenced = new Set([...frame.matchAll(/"([a-z-]+\.(?:css|js))"/g)].map((match) => match[1]));
    expect(referenced.size).toBeGreaterThan(15);
    for (const file of referenced) expect(copied, file).toContain(`"${file}"`);
  });

  it("both preview frames keep announcing until the editor answers", () => {
    for (const file of ["widget-preview.storefront.tsx", "widget-preview.carousel.tsx"]) {
      expect(read(ROOT, "app", "routes", file)).toMatch(/if \(heardFromEditor \|\| attempts\+\+ > 40\) return;/);
    }
  });
});

// A review that earned a Review Reward says so wherever a shopper reads it (FTC 16 CFR 465,
// UK DMCC Act). Pinned per surface, because one widget forgetting it would present a rewarded
// review as unprompted.
describe("rewarded reviews are disclosed on every surface", () => {
  it("one shared renderer, with plain words", () => {
    const shared = read(ASSETS, "imagyn-appearance.js");
    expect(shared).toContain("renderRewardNote: function (review) {");
    expect(shared).toContain("Received a reward for this review");
  });

  it.each(["reviews-widget.js", "review-carousel.js", "video-reviews-carousel.js", "floating-reviews.js"])(
    "%s draws it",
    (file) => {
      expect(read(ASSETS, file)).toMatch(/renderRewardNote\(review\)/);
    },
  );

  it("every block that draws it loads the stylesheet that styles it", () => {
    for (const block of ["star_rating.liquid", "review_carousel.liquid", "video_reviews_carousel.liquid", "floating_reviews.liquid"]) {
      expect(read(BLOCKS, block)).toContain("'imagyn-utilities.css' | asset_url | stylesheet_tag");
    }
    expect(read(ASSETS, "imagyn-utilities.css")).toContain(".imagyn-review-card__reward {");
  });

  it("every storefront endpoint sends the flag", () => {
    expect(read(ROOT, "app", "routes", "api.reviews.tsx")).toContain("rewarded: isRewardedReview(review),");
    expect(read(ROOT, "app", "routes", "api.reviews.floating.tsx")).toContain("rewarded: isRewardedReview(review),");
    expect(read(ROOT, "app", "routes", "api.reviews.featured.tsx")).toContain("rewarded: review.rewarded,");
    expect(read(ROOT, "app", "routes", "api.reviews.video-carousel.tsx")).toContain("rewarded: review.rewarded,");
    expect(read(ROOT, "app", "services", "reviewSite.server.ts")).toContain("rewarded: isRewardedReview(review),");
  });
});
