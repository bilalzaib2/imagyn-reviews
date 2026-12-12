// Live preview frame for the storefront widgets edited in the app: Trust Badge, Product Rating
// Badge, Collection Rating Badges, the two AI summary blocks and Product Reviews.
//
// Unlike widget-preview.carousel.tsx, nothing here re-implements a widget. The frame loads the
// storefront's own scripts and stylesheets (copied verbatim by scripts/copy-preview-assets.mjs)
// and answers the one request each script makes — GET /apps/reviews/... — from a fetch shim
// that builds the response from fixture data plus the settings being edited. The script then
// runs its real fetch, parse and render path, so the preview cannot drift from the storefront.
// On every new draft the block is rebuilt and Shopify's own `shopify:section:load` event is
// fired, the same hook the Theme Editor uses, which every script already listens for.
//
// Deliberately unauthenticated, like the other preview frames: it ships no store data. The
// fixture is illustrative (labelled as such in the editor) and drafts arrive by postMessage
// from the authenticated editor, accepted from this app's own origin only.
import { PREVIEW_FIXTURE } from "../services/storefrontWidgets.shared";
import { SHOPPER_PILLAR_CRITERIA } from "../services/trustCertification.presentation";

type PreviewWidget = "trust" | "rating" | "collection" | "productAi" | "storeAi" | "reviews" | "storeReviews" | "floating" | "video";

const WIDGETS: Record<PreviewWidget, { styles: string[]; scripts: string[]; markup: string }> = {
  trust: {
    styles: ["imagyn-component-modal.css", "imagyn-component-histogram.css", "imagyn-component-trust-badge.css"],
    scripts: ["trust-badge.js"],
    markup: '<div class="imagyn-trust-badge-wrap" data-imagyn-trust-badge hidden></div>',
  },
  rating: {
    styles: ["imagyn-component-summary.css", "rating-badge.css"],
    scripts: ["rating-badge.js"],
    markup:
      '<p class="frame-product">Everyday Tote</p>' +
      '<div class="imagyn-rating-badge" data-imagyn-rating-badge data-product-id="1" data-empty-state="hide" hidden></div>',
  },
  collection: {
    styles: ["imagyn-component-badge.css", "collection-rating-badges.css"],
    scripts: ["collection-rating-badges.js"],
    // The Dawn card structure collection-rating-badges.js recognises.
    markup:
      '<div class="frame-grid">' +
      ["preview-a", "preview-b", "preview-c"]
        .map(
          (handle, index) =>
            `<div class="card-wrapper"><div class="frame-tile"></div><h3 class="card__heading">` +
            `<a class="full-unstyled-link" href="/products/${handle}">Product ${index + 1}</a></h3>` +
            `<div class="price">$${24 + index * 8}.00</div></div>`,
        )
        .join("") +
      "</div>",
  },
  productAi: {
    styles: ["imagyn-component-ratings-section.css", "imagyn-component-summary.css"],
    scripts: ["ai-review-summary.js"],
    markup: '<div class="imagyn-ai-summary-block" data-imagyn-ai-summary-block data-product-id="1" hidden></div>',
  },
  storeAi: {
    styles: ["imagyn-component-ratings-section.css", "imagyn-component-summary.css"],
    scripts: ["store-ai-summary.js"],
    markup: '<div class="imagyn-store-ai-summary" data-imagyn-store-ai-summary hidden></div>',
  },
  storeReviews: {
    styles: ["imagyn-component-histogram.css", "imagyn-component-summary.css", "imagyn-component-store-reviews.css"],
    scripts: ["store-reviews.js"],
    markup: '<div data-imagyn-store-reviews data-heading="Customer reviews" data-cta-label="Shop and review" data-cta-url="#"></div>',
  },
  floating: {
    styles: ["imagyn-component-histogram.css", "imagyn-component-floating-reviews.css"],
    scripts: ["floating-reviews.js"],
    // The tab renders at the frame's edge; opening it shows the drawer's settings.
    markup:
      '<p class="frame-product">Your storefront page</p>' +
      '<div class="imagyn-floating-reviews" data-imagyn-floating-reviews data-enabled="true" data-label="Reviews" ' +
      'data-heading="Reviews" data-cta-label="Write a Review" data-cta-url="#"></div>',
  },
  video: {
    styles: ["imagyn-component-video-carousel.css"],
    scripts: ["video-reviews-carousel.js"],
    // video_reviews_carousel.liquid with its layout settings at their defaults.
    markup:
      '<div class="imagyn-vcarousel imagyn-vcarousel--align-left imagyn-vcarousel--width-wide" data-imagyn-video-carousel ' +
      'data-heading="See it from real customers" data-video-count="12" data-empty-behavior="hide" ' +
      'style="--imagyn-vcarousel-cards-desktop: 4; --imagyn-vcarousel-cards-tablet: 2; --imagyn-vcarousel-cards-mobile: 1.2; ' +
      '--imagyn-vcarousel-gap: 16px; --imagyn-vcarousel-radius: 14px; --imagyn-vcarousel-ratio: 9 / 16; --imagyn-vcarousel-play-size: 56px;">' +
      '<div class="imagyn-vcarousel__header" data-imagyn-vcarousel-header hidden></div>' +
      '<div class="imagyn-vcarousel__viewport" data-imagyn-vcarousel-viewport><ul class="imagyn-vcarousel__track" data-imagyn-vcarousel-track></ul></div>' +
      '<div class="imagyn-vcarousel__controls" data-imagyn-vcarousel-controls hidden></div>' +
      '<div class="imagyn-vcarousel__dots" data-imagyn-vcarousel-dots hidden></div></div>',
  },
  reviews: {
    styles: [
      "imagyn-component-histogram.css",
      "imagyn-component-empty-state.css",
      "imagyn-component-skeleton.css",
      "imagyn-component-summary.css",
      "imagyn-component-media-gallery.css",
      "imagyn-component-lightbox.css",
      "imagyn-component-ratings-section.css",
      "imagyn-component-review-card.css",
      "reviews-widget.css",
    ],
    scripts: ["reviews-widget.js"],
    // star_rating.liquid's markup with every setting at its default (none emitted).
    markup:
      '<div class="imagyn-ratings-section" data-imagyn-ratings-section><div class="imagyn-ratings-section__inner">' +
      '<h2 class="imagyn-ratings-section__heading">Ratings &amp; Reviews</h2>' +
      '<div class="imagyn-reviews" data-imagyn-reviews data-product-id="1">' +
      "<div data-imagyn-summary></div><div data-imagyn-attributes></div><div data-imagyn-gallery></div>" +
      '<div data-imagyn-sort></div><div class="imagyn-reviews__results" data-imagyn-list></div>' +
      '<div class="imagyn-reviews__write" data-imagyn-write></div></div></div></div>',
  },
};

const FIXTURE_REVIEWS = [
  { id: "p1", reviewerName: "Amelia R.", rating: 5, title: "Exactly as described", content: "Arrived quickly and the quality is better than I expected. Already ordered a second.", verifiedPurchase: true, daysAgo: 4 },
  { id: "p2", reviewerName: "Jonas P.", rating: 4, title: "Sturdy and roomy", content: "Holds everything I need for the day. I would like one more colour option.", verifiedPurchase: true, daysAgo: 11 },
  { id: "p3", reviewerName: "Sam K.", rating: 5, title: "Great gift", content: "Bought this as a present and it was a hit.", verifiedPurchase: false, daysAgo: 23 },
];

function isPreviewWidget(value: string | null): value is PreviewWidget {
  return value !== null && value in WIDGETS;
}

export const loader = async ({ request }: { request: Request }): Promise<Response> => {
  const requested = new URL(request.url).searchParams.get("widget");
  const widget: PreviewWidget = isPreviewWidget(requested) ? requested : "trust";
  const config = WIDGETS[widget];

  const fixture = {
    ...PREVIEW_FIXTURE,
    criteria: SHOPPER_PILLAR_CRITERIA,
    reviews: FIXTURE_REVIEWS,
  };

  const styles = ["imagyn-tokens.css", "imagyn-typography.css", "imagyn-utilities.css", ...config.styles]
    .map((file) => `<link rel="stylesheet" href="/appearance-preview/${file}">`)
    .join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Widget preview</title>
${styles}
<style>
  /* The frame's own page, not the widget. Nothing here touches an .imagyn-* rule. */
  html, body { margin: 0; }
  body { padding: 24px 20px; background: #ffffff; color: #1e1f1c; font-family: Helvetica, Arial, sans-serif; }
  .frame-product { margin: 0 0 8px; font-size: 20px; font-weight: 600; }
  .frame-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 16px; }
  .frame-grid .card-wrapper { text-align: var(--frame-card-align, left); }
  .frame-tile { aspect-ratio: 1; border-radius: 8px; background: #eef1ee; margin-bottom: 8px; }
  .card__heading { margin: 0 0 4px; font-size: 14px; font-weight: 500; }
  .card__heading a { color: inherit; text-decoration: none; }
  .price { font-size: 13px; color: #555; }
</style>
</head>
<body>
<div id="stage">${config.markup}</div>
<script>
(function () {
  var WIDGET = ${JSON.stringify(widget)};
  var MARKUP = ${JSON.stringify(config.markup)};
  var FIXTURE = ${JSON.stringify(fixture)};
  var draft = { customization: {}, widgetSettings: {}, certified: true, appearance: null };

  // Sample artwork, labelled as samples in the editor, so the gallery settings can be tried on a
  // store that has no customer photos yet.
  var SAMPLE_MEDIA = ["one", "two", "three", "one", "two", "three", "one", "two"].map(function (name, index) {
    return { id: "s" + index, reviewId: "p1", type: "IMAGE", url: "/preview-media/" + name + ".svg", thumbnailUrl: "/preview-media/" + name + ".svg" };
  });

  function daysAgo(days) {
    return new Date(Date.now() - days * 86400000).toISOString();
  }

  function respond(body) {
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }));
  }

  function totals() {
    var counts = FIXTURE.ratingCounts;
    var total = 0;
    var sum = 0;
    for (var star = 1; star <= 5; star++) {
      total += counts[star];
      sum += counts[star] * star;
    }
    return { totalReviews: total, averageRating: Math.round((sum / total) * 10) / 10, ratingCounts: counts };
  }

  // The storefront's one request, answered from the draft. Shapes match the real endpoints
  // (api.reviews.tsx, api.reviews.trust.tsx, api.reviews.batch.tsx, api.reviews.store-ai-summary.tsx).
  var realFetch = window.fetch;
  window.fetch = function (url, options) {
    var path = String(url);
    var c = draft.customization || {};
    var insights = { positives: FIXTURE.positives, negatives: FIXTURE.negatives };

    if (path.indexOf("/apps/reviews/trust") === 0) {
      return respond({
        ok: true,
        store: { name: FIXTURE.storeName },
        // Same shape as api.reviews.trust.tsx: a store that is not certified gets no criteria.
        trust: {
          status: draft.certified ? "certified" : "not_certified",
          certified: Boolean(draft.certified),
          paused: false,
          verifiedReviewCount: FIXTURE.verifiedReviewCount,
          verifiedAverageRating: FIXTURE.verifiedAverageRating,
          lastCheckedAt: new Date().toISOString(),
          pillars: draft.certified
            ? Object.keys(FIXTURE.criteria).map(function (key, index) {
                return {
                  key: key,
                  title: ["Transparent review practices", "Real completed orders", "Clear shipping and refund policies", "Established store"][index],
                  status: "met",
                  statusLabel: "Met",
                  criterion: FIXTURE.criteria[key],
                };
              })
            : [],
        },
        ratingDistribution: FIXTURE.ratingCounts,
        media: [],
        storeAiSummary: null,
        appearance: draft.appearance,
        customization: { trustBadge: c.trustBadge },
      });
    }

    if (path.indexOf("/apps/reviews/store-ai-summary") === 0) {
      return respond({
        ok: true,
        appearance: draft.appearance,
        storeAiSummary: { summary: FIXTURE.summary, reviewCountUsed: FIXTURE.reviewCountUsed, positives: insights.positives, negatives: insights.negatives },
        customization: { storeAiSummary: c.storeAiSummary },
      });
    }

    if (path.indexOf("/apps/reviews/batch") === 0) {
      var byHandle = {};
      ["preview-a", "preview-b", "preview-c"].forEach(function (handle, index) {
        byHandle[handle] = { averageRating: [4.8, 4.5, 4.9][index], totalReviews: [128, 36, 212][index] };
      });
      return respond({ ok: true, byProductId: {}, byHandle: byHandle, appearance: draft.appearance, customization: { collectionBadge: c.collectionBadge } });
    }

    if (path.indexOf("/apps/reviews/store") === 0 && path.indexOf("/apps/reviews/store-ai-summary") !== 0) {
      return respond({
        ok: true,
        summary: totals(),
        appearance: draft.appearance,
        storeAiSummary: { summary: FIXTURE.summary, reviewCountUsed: FIXTURE.reviewCountUsed },
        customization: { storeReviews: c.storeReviews },
      });
    }

    if (path.indexOf("/apps/reviews/floating") === 0) {
      return respond({
        ok: true,
        scope: "store",
        productName: null,
        summary: totals(),
        appearance: draft.appearance,
        customization: { floatingReviews: c.floatingReviews },
        reviews: FIXTURE.reviews.map(function (review) {
          return { id: review.id, reviewerName: review.reviewerName, rating: review.rating, title: review.title, content: review.content, verifiedPurchase: review.verifiedPurchase, createdAt: daysAgo(review.daysAgo), media: [] };
        }),
      });
    }

    if (path.indexOf("/apps/reviews/video-carousel") === 0) {
      return respond({
        ok: true,
        locked: false,
        appearance: draft.appearance,
        customization: { videoCarousel: c.videoCarousel },
        reviews: FIXTURE.reviews.map(function (review, index) {
          return {
            id: review.id,
            reviewerName: review.reviewerName,
            rating: review.rating,
            content: review.content,
            verifiedPurchase: review.verifiedPurchase,
            media: [{ type: "VIDEO", url: "/preview-media/sample-video.mp4", thumbnailUrl: null }],
            product: { id: "p" + index, name: "Everyday Tote", handle: "everyday-tote", featuredImage: null, averageRating: 4.7, totalReviews: 128 },
          };
        }),
      });
    }

    if (path.indexOf("/apps/reviews/vote") === 0) {
      return respond({ ok: false, error: "Voting is disabled in the preview." });
    }

    if (path.indexOf("/apps/reviews") === 0) {
      // The Product Reviews editor sends the store's own reviews (reviewsData), "empty" for a
      // product before its first review, or nothing for the samples below.
      var settings = draft.widgetSettings || {};
      var real = draft.reviewsData && typeof draft.reviewsData === "object" ? draft.reviewsData : null;
      var empty = draft.reviewsData === "empty";
      var sort = /[?&]sort=([a-z]+)/.exec(path);
      var appliedSort = (sort && sort[1]) || settings.defaultSort || "recent";
      var sampleReviews = FIXTURE.reviews.map(function (review, index) {
        return {
          id: review.id,
          reviewerName: review.reviewerName,
          rating: review.rating,
          title: review.title,
          content: review.content,
          verifiedPurchase: review.verifiedPurchase,
          createdAt: daysAgo(review.daysAgo),
          media: index === 0 ? [SAMPLE_MEDIA[0], SAMPLE_MEDIA[1]] : [],
          helpfulCount: [6, 2, 0][index] || 0,
          notHelpfulCount: 0,
          myVote: null,
          reply: index === 1 ? "Thank you — a second colour is on its way this spring." : null,
          repliedAt: index === 1 ? daysAgo(9) : null,
        };
      });
      var reviews = empty ? [] : real ? real.reviews : sampleReviews;
      return respond({
        ok: true,
        summary: empty ? { averageRating: 0, totalReviews: 0, ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } : real ? real.summary : totals(),
        widget: { type: "review-list", settings: settings },
        permissions: { canUseAdvancedLayout: true },
        pagination: { offset: 0, total: reviews.length, hasMore: false, sort: appliedSort, filter: "" },
        appearance: draft.appearance,
        aiSummary: empty
          ? null
          : real
            ? real.aiSummary
            : {
                summary: FIXTURE.summary,
                recommendation: FIXTURE.recommendation,
                positives: insights.positives,
                negatives: insights.negatives,
                reviewCountUsed: FIXTURE.reviewCountUsed,
              },
        gallery: empty || settings.showGallery === false ? [] : real ? real.gallery : SAMPLE_MEDIA,
        reviews: reviews,
        customization: { ratingBadge: c.ratingBadge, productAiSummary: c.productAiSummary },
      });
    }

    return realFetch.call(window, url, options);
  };

  var stage = document.getElementById("stage");

  // Rebuilds the block and lets its own script render it again, exactly as the Theme Editor
  // does after a section re-render.
  function rerender() {
    if (WIDGET === "collection") {
      var align = draft.cardAlign === "center" ? "center" : "left";
      stage.style.setProperty("--frame-card-align", align);
    }
    // A floating embed already drawn by an earlier draft leaves its tab behind; start clean.
    document.querySelectorAll(".imagyn-floating-reviews__tab, .imagyn-floating-reviews__panel, .imagyn-floating-reviews__overlay").forEach(function (el) {
      el.remove();
    });
    stage.innerHTML = MARKUP;
    stage.dispatchEvent(new CustomEvent("shopify:section:load", { bubbles: true }));
  }

  var heardFromEditor = false;

  window.addEventListener("message", function (event) {
    if (event.origin !== window.location.origin) return;
    if (!event.data || event.data.source !== "imagyn-widget-draft") return;
    heardFromEditor = true;
    draft = event.data;
    rerender();
  });

  // Announced until the editor answers. The frame is server-rendered, so it can load and
  // announce itself before the editor page has hydrated and is listening; a single announcement
  // is then lost and the preview never follows the settings.
  if (window.parent !== window) {
    var attempts = 0;
    (function announce() {
      if (heardFromEditor || attempts++ > 40) return;
      window.parent.postMessage({ source: "imagyn-widget-preview-ready", widget: WIDGET }, window.location.origin);
      setTimeout(announce, 250);
    })();
  }
})();
</script>
<script src="/appearance-preview/imagyn-appearance.js"></script>
${config.scripts
  .map((file) => `<script src="/appearance-preview/${file}"${widget === "collection" ? " data-imagyn-collection-badges" : ""}></script>`)
  .join("\n")}
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
};
