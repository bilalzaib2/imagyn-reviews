// The Review Carousel editor's live preview target.
//
// WHY A ROUTE AND NOT A COMPONENT
//
// The carousel editor used to preview itself with a second renderer: CarouselPreviewCard, a
// React component with its own stylesheet, reproducing the storefront card in a different
// language. Two renderers for one widget drift, and the drift is invisible — the merchant sees
// a tidy preview and the shopper sees something else.
//
// This frame is the storefront's own CSS. Every stylesheet below is the real file from
// extensions/imagyn-review-widgets/assets, copied verbatim by scripts/copy-preview-assets.mjs,
// and the inline style and data attributes the parent posts are the exact strings
// carouselSettings.shared.ts hands the storefront. So colour, radius, spacing, typography,
// image placement, card layout and every structural rule come from the storefront, not from
// here.
//
// What this file does own is the slide MARKUP, because the storefront builds its markup in
// review-carousel.js at runtime from an app-proxy response this admin frame cannot call. The
// renderer below is a deliberate port of that file's renderSlide, and
// widget-preview.carousel.test.ts pins every class name, every settings flag and the
// hierarchy against review-carousel.js, so a change there fails a test here rather than
// quietly making the preview a liar.
//
// Deliberately unauthenticated, exactly like appearance-preview.tsx: it ships no data at all.
// The reviews it renders arrive by postMessage from the editor, which IS authenticated, and
// the same-origin check below is what keeps anyone else from driving the frame.
//
// It is also deliberately NOT the appearance-preview route. That one previews brand tokens
// across every surface and has to stay a fixed fixture; this one renders one widget from the
// merchant's own reviews under settings they are editing live.

// Reads nothing from the request: the frame ships no data of its own.
export const loader = async (): Promise<Response> => {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Review Carousel preview</title>
<link rel="stylesheet" href="/appearance-preview/imagyn-tokens.css">
<link rel="stylesheet" href="/appearance-preview/imagyn-typography.css">
<link rel="stylesheet" href="/appearance-preview/imagyn-utilities.css">
<link rel="stylesheet" href="/appearance-preview/imagyn-component-badge.css">
<link rel="stylesheet" href="/appearance-preview/imagyn-component-review-card.css">
<link rel="stylesheet" href="/appearance-preview/imagyn-component-carousel.css">
<link rel="stylesheet" href="/appearance-preview/imagyn-component-skeleton.css">
<style>
  /* The frame's own page, not the widget. Nothing here touches an .imagyn-* rule. */
  html, body { margin: 0; }
  body { padding: 20px; background: #ffffff; font-family: Helvetica, Arial, sans-serif; }
  .frame-note {
    margin: 0 0 12px;
    font-size: 12px;
    /* 0.62 black on white is 6:1. It was 0.45 — 3.4:1, under AA for 12px text. */
    color: rgba(0, 0, 0, 0.62);
  }
  .frame-note:empty { display: none; }
</style>
</head>
<body>
<p class="frame-note" id="note"></p>
<div class="imagyn-carousel" id="carousel" data-imagyn-carousel></div>

<script src="/appearance-preview/imagyn-appearance.js"></script>
<script>
(function () {
  var container = document.getElementById("carousel");
  var note = document.getElementById("note");

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Per-star elements, so --imagyn-color-star-empty shows. Mirrors ImagynShared.renderStars.
  function renderStars(rating) {
    var full = Math.round(Number(rating) || 0);
    var out = "";
    for (var i = 0; i < 5; i++) {
      out += i < full
        ? '<span class="imagyn-star">&#9733;</span>'
        : '<span class="imagyn-star imagyn-star--empty">&#9734;</span>';
    }
    return out;
  }

  var VERIFIED_BADGE =
    '<span class="imagyn-review-card__verified">' +
    '<svg class="imagyn-review-card__verified-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
    '<circle cx="10" cy="10" r="10" fill="currentColor"></circle>' +
    '<path d="M6 10.4 8.7 13 14 7.5" stroke="var(--imagyn-color-surface, #fff)" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"></path>' +
    "</svg>" +
    '<span class="imagyn-review-card__verified-label">Verified Buyer</span>' +
    "</span>";

  var PLAY_ICON =
    '<svg class="imagyn-carousel__media-play" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">' +
    '<circle cx="12" cy="12" r="11" fill="rgba(0,0,0,0.55)"></circle>' +
    '<path d="M10 8.5 16 12l-6 3.5z" fill="#fff"></path>' +
    "</svg>";

  // A port of review-carousel.js's renderSlide. Same order, same classes, same flags:
  // the review, then its rating, then who wrote it, then what it is about.
  function renderSlide(review, settings) {
    var media = null;
    var items = review.media || [];
    for (var i = 0; i < items.length; i++) {
      var eligible = items[i].type === "VIDEO" ? settings.showVideo : settings.showImages;
      if (eligible) { media = items[i]; break; }
    }

    var html = '<li class="imagyn-carousel__slide" data-review-id="' + escapeHtml(review.id) + '">';
    html += '<div class="imagyn-review-card' + (media ? " imagyn-review-card--media" : "") + '">';

    if (media) {
      var mediaAlt =
        (media.type === "VIDEO" ? "Video" : "Photo") + " from " + review.reviewerName + "'s review" +
        (review.product && review.product.name ? " of " + review.product.name : "");
      // Same source the storefront uses: the thumbnail, else the file itself. A video with no
      // thumbnail has no image to show at all — its URL is a video, not a picture — so it gets
      // a dark tile and the play mark rather than a broken image and its alt text.
      var src = media.thumbnailUrl || (media.type === "VIDEO" ? "" : media.url);
      html += src
        ? '<div class="imagyn-carousel__media-wrap">' +
          '<img class="imagyn-carousel__media" src="' + escapeHtml(src) + '" alt="' + escapeHtml(mediaAlt) + '" loading="lazy" />' +
          (media.type === "VIDEO" ? PLAY_ICON : "") +
          "</div>"
        : '<div class="imagyn-carousel__media-wrap" role="img" aria-label="' + escapeHtml(mediaAlt) + '"' +
          ' style="min-height:120px;background:#1f2420;display:flex;align-items:center;justify-content:center">' +
          PLAY_ICON +
          "</div>";
    }

    html += '<div class="imagyn-carousel__content">';
    html += '<div class="imagyn-carousel__text">';

    if (settings.showTitle && review.title) {
      html += '<p class="imagyn-review-card__title">' + escapeHtml(review.title) + "</p>";
    }
    if (settings.showBody) {
      html += '<p class="imagyn-review-card__body">' + escapeHtml(review.content) + "</p>";
    }
    if (settings.showRating) {
      html += '<span class="imagyn-review-card__stars" aria-hidden="true">' + renderStars(review.rating) + "</span>";
      html += '<span class="imagyn-visually-hidden">Rated ' + escapeHtml(review.rating) + " out of 5 stars</span>";
    }

    var identity = "";
    if (settings.showName) {
      identity += '<span class="imagyn-review-card__name">' + escapeHtml(review.reviewerName) + "</span>";
    }
    if (settings.showVerifiedBadge && review.verifiedPurchase) {
      identity += VERIFIED_BADGE;
    }

    if (identity || settings.showDate) {
      html += '<div class="imagyn-review-card__header">';
      if (identity) html += '<span class="imagyn-review-card__identity">' + identity + "</span>";
      if (settings.showDate) html += '<span class="imagyn-review-card__date">' + escapeHtml(review.createdAt) + "</span>";
      html += "</div>";
    }
    html += "</div>";

    if (settings.showProduct && review.product) {
      var productInner =
        (settings.showProductImage && review.product.featuredImage
          ? '<img class="imagyn-carousel__product-image" src="' + escapeHtml(review.product.featuredImage) + '" alt="" loading="lazy" />'
          : "") +
        '<span class="imagyn-carousel__product-name">' + escapeHtml(review.product.name) + "</span>";
      html += '<div class="imagyn-carousel__product">' + productInner + "</div>";

      if (review.product.totalReviews > 0) {
        html +=
          '<div class="imagyn-carousel__product-rating">' +
          '<span aria-hidden="true">' + renderStars(review.product.averageRating) + "</span>" +
          '<span class="imagyn-carousel__product-rating-count">(' + escapeHtml(review.product.totalReviews) + ")</span>" +
          "</div>";
      }
    }

    html += "</div></div></li>";
    return html;
  }

  function renderSummary(reviews) {
    var total = 0;
    for (var i = 0; i < reviews.length; i++) total += Number(reviews[i].rating) || 0;
    var average = reviews.length > 0 ? total / reviews.length : 0;

    return (
      '<div class="imagyn-carousel__summary">' +
      '<span class="imagyn-carousel__summary-stars" aria-hidden="true">' + renderStars(average) + "</span>" +
      '<span class="imagyn-carousel__summary-score" aria-hidden="true">' + average.toFixed(2) + "</span>" +
      '<span class="imagyn-carousel__summary-count" aria-hidden="true">(' + reviews.length + ")</span>" +
      "</div>"
    );
  }

  function render(payload) {
    var settings = payload.settings || {};
    var reviews = payload.reviews || [];

    // The widget's own inline style, computed by carouselSettings.shared.ts — the same string
    // the storefront receives. Replaced rather than appended on every message, because this
    // frame is edited live and appending would grow without bound.
    container.setAttribute("style", payload.css || "");

    var attributes = payload.attributes || {};
    for (var name in attributes) {
      if (!Object.prototype.hasOwnProperty.call(attributes, name)) continue;
      if (attributes[name] === null || attributes[name] === "") container.removeAttribute(name);
      else container.setAttribute(name, String(attributes[name]));
    }

    var slides = "";
    for (var i = 0; i < reviews.length; i++) slides += renderSlide(reviews[i], settings);

    container.innerHTML =
      (settings.showSummary === false ? "" : renderSummary(reviews)) +
      '<div class="imagyn-carousel__viewport"><ul class="imagyn-carousel__track">' + slides + "</ul></div>" +
      (settings.showDots
        ? '<div class="imagyn-carousel__controls"><div class="imagyn-carousel__dots">' +
          '<span class="imagyn-carousel__dot imagyn-carousel__dot--active"></span>' +
          '<span class="imagyn-carousel__dot"></span>' +
          "</div></div>"
        : "");

    if (payload.appearance && window.ImagynAppearance) {
      window.ImagynAppearance.apply(payload.appearance, container);
    }

    note.textContent = payload.note || "";
  }

  var heardFromEditor = false;

  window.addEventListener("message", function (event) {
    // Only this app's own origin may drive this frame. The editor that legitimately posts here
    // is a route on the same app, so a same-origin check costs nothing — whereas without it
    // any third-party page could iframe this route and push arbitrary markup into it. The
    // sender performs the mirror-image check by targeting window.location.origin, never "*".
    if (event.origin !== window.location.origin) return;
    if (!event.data || event.data.source !== "imagyn-carousel-draft") return;
    heardFromEditor = true;
    render(event.data);
  });

  // Tells the editor the frame is listening. Without it the first message can be posted before
  // this script has run, and the preview stays empty until the merchant happens to change
  // something.
  // Announced until the editor answers. The frame is server-rendered, so it can load and
  // announce itself before the editor has hydrated and is listening; a single announcement was
  // then lost and the preview stopped following the settings (same fix as
  // widget-preview.storefront.tsx).
  if (window.parent !== window) {
    var attempts = 0;
    (function announce() {
      if (heardFromEditor || attempts++ > 40) return;
      window.parent.postMessage({ source: "imagyn-carousel-preview-ready" }, window.location.origin);
      setTimeout(announce, 250);
    })();
  }
})();
</script>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Same as any admin response: this frame is only ever embedded by this app.
      "Cache-Control": "no-store",
    },
  });
};
