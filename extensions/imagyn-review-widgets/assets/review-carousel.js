(function () {
  // Same App Proxy requirement as every other widget script — Shopify's proxy layer
  // appends `shop` (plus the signature it verifies) to every proxied request automatically;
  // this never needs to add it itself. See reviews-widget.js's own header comment.
  var PROXY_PATH = "/apps/reviews/featured";

  var renderStars = window.ImagynShared.renderStars;

  // Same reduced-motion guard rating-badge.js/reviews-widget.js apply to their own
  // scroll-into-view calls — per STOREFRONT_DESIGN_SYSTEM.md §10, every transition in
  // this system (including a nav-driven scroll) needs a reduced-motion variant. Autoplay
  // is stronger than a transition — unsolicited continuous motion is exactly what
  // prefers-reduced-motion exists to prevent — so autoplay is disabled entirely below,
  // not just de-animated.
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value === null || value === undefined ? "" : String(value);
    return div.innerHTML;
  }

  // Same short-date format reviews-widget.js's own formatDate uses, for visual consistency
  // between the two review-card renderers.
  function formatDate(value) {
    try {
      return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    } catch (error) {
      return "";
    }
  }

  // Mirrors reviews-widget.js's renderVerifiedBadge exactly (same filled-circle-with-
  // cutout-check icon, same imagyn-review-card__verified-icon/-label classes, same
  // "Verified Buyer" label) — kept as its own small copy rather than a cross-script
  // import, matching this extension's existing convention of each widget script being
  // self-contained (see rating-badge.js/collection-rating-badges.js, which don't share
  // helpers with reviews-widget.js either beyond window.ImagynShared/ImagynAppearance).
  function renderVerifiedBadge(review) {
    if (!review.verifiedPurchase) {
      return "";
    }
    return (
      '<span class="imagyn-review-card__verified">' +
      '<svg class="imagyn-review-card__verified-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
      '<circle cx="10" cy="10" r="10" fill="currentColor"></circle>' +
      '<path d="M6 10.4 8.7 13 14 7.5" stroke="var(--imagyn-color-surface, #fff)" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"></path>' +
      "</svg>" +
      '<span class="imagyn-review-card__verified-label">Verified Buyer</span>' +
      "</span>"
    );
  }

  var CHEVRON_LEFT = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // Reads the block's Theme Editor settings straight off the container's data attributes —
  // same convention data-heading/data-review-count already established. A boolean checkbox
  // setting serializes as the literal string "true"/"false" in Liquid; only an explicit
  // "false" turns a flag off, so a missing/unexpected attribute value fails open (matches
  // every show_* default being true in the schema).
  function readSettings(container) {
    function bool(name, fallback) {
      var value = container.getAttribute(name);
      if (value === null) return fallback;
      return value !== "false";
    }

    var autoplaySpeed = parseFloat(container.getAttribute("data-autoplay-speed"));

    return {
      showRating: bool("data-show-rating", true),
      showDate: bool("data-show-date", true),
      showName: bool("data-show-name", true),
      showImages: bool("data-show-images", true),
      showVideo: bool("data-show-video", true),
      showProduct: bool("data-show-product", true),
      // No Theme Editor counterpart — the thumbnail is a dashboard-only setting. The default
      // keeps the pre-existing behaviour for a storefront running against an older response
      // that carries no app settings at all, where `settings` is only ever readSettings'
      // output: such a block showed the thumbnail, and still does.
      showProductImage: bool("data-show-product-image", true),
      showSummary: bool("data-show-summary", true),
      showAiSummary: bool("data-show-ai-summary", true),
      showArrows: bool("data-show-arrows", true),
      showDots: bool("data-show-dots", false),
      autoplay: bool("data-autoplay", false),
      autoplaySpeed: isFinite(autoplaySpeed) && autoplaySpeed > 0 ? autoplaySpeed : 5,
      noImageFallback: container.getAttribute("data-no-image-fallback") || "text",
    };
  }

  // Imagyn's own small brand mark (public/assets/imagyn-emblem.svg, inlined) — used to mark
  // the store-wide rating summary as verified by Imagyn's own review collection, not a
  // generic checkmark. currentColor (not the source file's hardcoded #070808) so it follows
  // the badge's own text color like every other icon in this widget.
  var IMAGYN_ICON =
    '<svg class="imagyn-carousel__summary-icon" viewBox="0 0 54.86 54.58" aria-hidden="true" focusable="false">' +
    '<circle cx="27.46" cy="7.01" r="7.01" fill="currentColor"/>' +
    '<circle cx="27.4" cy="47.57" r="7.01" fill="currentColor"/>' +
    '<circle cx="47.85" cy="7.01" r="4.67" fill="currentColor"/>' +
    '<circle cx="47.85" cy="47.57" r="4.67" fill="currentColor"/>' +
    '<circle cx="47.85" cy="27.32" r="7.01" fill="currentColor"/>' +
    '<circle cx="7.01" cy="7.01" r="4.67" fill="currentColor"/>' +
    '<circle cx="7.01" cy="47.57" r="4.67" fill="currentColor"/>' +
    '<circle cx="7.01" cy="27.26" r="7.01" fill="currentColor"/>' +
    "</svg>";

  // The store-wide summary row shown above the cards (real average + count across every
  // approved review, not just the ones featured in this carousel — see
  // getPublicStoreReviewSummary). Hidden entirely when the store genuinely has zero approved
  // reviews yet, same "never show a fake/empty metric" rule the per-product rating row above
  // follows.
  function renderSummary(storeSummary) {
    if (!storeSummary || !storeSummary.totalReviews) {
      return "";
    }
    var average = storeSummary.averageRating;
    var count = storeSummary.totalReviews;
    return (
      '<div class="imagyn-carousel__summary">' +
      '<span class="imagyn-carousel__summary-stars" aria-hidden="true">' + renderStars(average) + "</span>" +
      '<span class="imagyn-carousel__summary-score" aria-hidden="true">' + average.toFixed(2) + "</span>" +
      '<span class="imagyn-carousel__summary-count" aria-hidden="true">(' + count + ")</span>" +
      '<span class="imagyn-carousel__summary-badge">' +
      IMAGYN_ICON +
      '<span class="imagyn-carousel__summary-badge-label">Verified</span>' +
      "</span>" +
      '<span class="imagyn-visually-hidden">Average rating ' + average.toFixed(2) + " out of 5 from " + count +
      " review" + (count === 1 ? "" : "s") + "</span>" +
      "</div>"
    );
  }

  // Same markup/classes as reviews-widget.js's/store-reviews.js's own renderAiSummary — one
  // shared visual component. aiSummary.scope ("product" or "store", set by
  // api.reviews.featured.tsx's getCarouselAiSummary) decides only WHICH real, persisted
  // summary this instance is showing — never a third, carousel-specific AI summary type.
  // Sits above the cards as its own section-level block, not inside any one card, so
  // integrating it never touches the card layout (image/review/stars/customer/product/
  // secondary-rating) at all.
  function renderAiSummary(aiSummary) {
    if (!aiSummary || !aiSummary.summary) {
      return "";
    }
    return (
      '<div class="imagyn-ai-summary imagyn-carousel__ai-summary">' +
      '<p class="imagyn-ratings-section__label imagyn-ai-summary__heading">AI Review Summary</p>' +
      '<p class="imagyn-ai-summary__text">' + escapeHtml(aiSummary.summary) + "</p>" +
      "</div>"
    );
  }

  var PLAY_ICON =
    '<svg class="imagyn-carousel__media-play" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">' +
    '<circle cx="12" cy="12" r="11" fill="rgba(0,0,0,0.55)"></circle>' +
    '<path d="M10 8.5v7l6-3.5-6-3.5z" fill="#fff"></path>' +
    "</svg>";

  // Media-first for any review that actually has a photo or video (the whole point of a
  // "Photo Reviews" carousel — see review.server.ts's media-aware backfill), a compact
  // text-only variant otherwise. This is a deliberate two-layout system, not one layout
  // with an optional image bolted on: imagyn-component-carousel.css keys off the
  // imagyn-review-card--media class to size/order each variant completely differently.
  // show_images/show_video are independent toggles, so a review with both photo and video
  // media respects whichever of the two the merchant left enabled. Shared by renderSlide (to
  // pick the one media item a slide shows) and the no_image_fallback "hide" filter (to decide
  // whether a review counts as having media at all).
  function getEligibleMedia(review, settings) {
    return (review.media || []).filter(function (item) {
      return item.type === "VIDEO" ? settings.showVideo : settings.showImages;
    });
  }


  // The same attributes as readSettings, but reporting only the ones actually present on the
  // element. readSettings deliberately still fills in defaults, because a storefront running
  // against an older response (no app-side settings in the payload) must keep working exactly
  // as it did; this reader exists purely to answer "did the merchant set this in the Theme
  // Editor?" without that defaulting hiding the answer.
  function readExplicitSettings(container) {
    var out = {};

    function boolAttr(attr, key) {
      var value = container.getAttribute(attr);
      if (value === null) return;
      out[key] = value !== "false";
    }
    function numberAttr(attr, key) {
      var value = parseFloat(container.getAttribute(attr));
      if (isFinite(value)) out[key] = value;
    }

    boolAttr("data-show-rating", "showRating");
    boolAttr("data-show-date", "showDate");
    boolAttr("data-show-name", "showName");
    boolAttr("data-show-images", "showImages");
    boolAttr("data-show-video", "showVideo");
    boolAttr("data-show-product", "showProduct");
    boolAttr("data-show-arrows", "showArrows");
    boolAttr("data-show-dots", "showDots");
    boolAttr("data-autoplay", "autoplay");
    numberAttr("data-autoplay-speed", "autoplaySpeed");
    numberAttr("data-cards-desktop", "cardsDesktop");
    numberAttr("data-cards-tablet", "cardsTablet");
    numberAttr("data-cards-mobile", "cardsMobile");

    return out;
  }

  // Merges the merchant's saved dashboard customization with this block's own Theme Editor
  // settings.
  //
  // Precedence is deliberate and is the whole of requirement 8's "preserve compatibility":
  // the dashboard configuration is the base, and a Theme Editor value only wins where the
  // merchant actually changed it from its schema default. review_carousel.liquid emits those
  // attributes only when they differ from the default, so a block a merchant tuned in the
  // Theme Editor keeps rendering exactly as it did, while a block they never touched picks up
  // whatever they set in Widgets → Review Carousel → Customize.
  //
  // Settings that exist only in the dashboard (image placement, card styling, typography and
  // the rest) have no Theme Editor counterpart at all, so they always come from here.
  function mergeCarouselSettings(themeSettings, appSettings) {
    var merged = {};
    var key;

    for (key in appSettings) {
      if (Object.prototype.hasOwnProperty.call(appSettings, key)) {
        merged[key] = appSettings[key];
      }
    }
    for (key in themeSettings) {
      if (Object.prototype.hasOwnProperty.call(themeSettings, key) && themeSettings[key] !== undefined) {
        merged[key] = themeSettings[key];
      }
    }

    // The renderer's own vocabulary predates the dashboard's; map the overlapping names once
    // here rather than renaming call sites throughout this file.
    if (appSettings) {
      if (merged.showName === undefined) merged.showName = appSettings.showReviewerName;
      if (merged.showImages === undefined) merged.showImages = appSettings.showMedia;
      if (merged.showVideo === undefined) merged.showVideo = appSettings.showMedia;
      if (merged.autoplaySpeed === undefined) merged.autoplaySpeed = appSettings.autoplaySpeed;
      // The dashboard calls these showProductName/showProductImage; this renderer has always
      // called the first showProduct and read the second from nowhere at all. Without the
      // mapping, review_carousel.liquid's "emit the attribute only if it differs from the
      // default" rule meant a block the merchant never touched in the Theme Editor had no
      // data-show-product attribute, readExplicitSettings reported nothing, and
      // merged.showProduct came out undefined — so the product row was never rendered on a
      // default block, and Widgets -> Review Carousel -> Customize's "Show product name"
      // switch did nothing at all.
      if (merged.showProduct === undefined) merged.showProduct = appSettings.showProductName;
      if (merged.showProductImage === undefined) merged.showProductImage = appSettings.showProductImage;

      // "Never show images" has to stop the markup being emitted, not merely hide it. The
      // card carries an --media modifier whose layout assumes a picture is there, so hiding
      // only the image left a card with a hole in it where the photo used to be — visible on
      // the Compact preset, which turns images off. Suppressing the media here removes the
      // modifier too, and the card lays out as the text-only card it now is.
      if (appSettings.imageVisibility === "never") {
        merged.showImages = false;
        merged.showVideo = false;
      }
    }

    return merged;
  }

  // Structural choices CSS alone cannot express — which side the image sits on, whether cards
  // stretch to equal height, how the arrows are positioned. Applied as data attributes so the
  // stylesheet owns the actual rules and this function owns no measurements.
  function applyStructuralSettings(container, settings) {
    function setAttr(name, value) {
      if (value === undefined || value === null || value === "") {
        container.removeAttribute(name);
      } else {
        container.setAttribute(name, String(value));
      }
    }

    setAttr("data-imagyn-image-position", settings.imagePosition);
    setAttr("data-imagyn-image-visibility", settings.imageVisibility);
    setAttr("data-imagyn-equal-height", settings.equalHeight ? "true" : "false");
    setAttr("data-imagyn-arrow-position", settings.arrowPosition);
    setAttr("data-imagyn-dot-style", settings.dotStyle);
    setAttr("data-imagyn-text-display", settings.textDisplay);
    setAttr("data-imagyn-hover", settings.hoverEffect);
  }

  function renderSlide(review, settings) {
    // At most one photo/video per slide — a carousel card is a compact preview, not the
    // full review detail (the Product Reviews Widget's gallery/lightbox already covers
    // that).
    var eligibleMedia = getEligibleMedia(review, settings);
    var media = eligibleMedia.length > 0 ? eligibleMedia[0] : null;

    var html = '<li class="imagyn-carousel__slide" data-review-id="' + escapeHtml(review.id) + '">';
    html += '<div class="imagyn-review-card' + (media ? " imagyn-review-card--media" : "") + '">';

    if (media) {
      // A real, data-derived description (who shared it, and what product it's of, when
      // known) rather than an empty alt — the photo itself is genuinely meaningful content
      // here (the whole point of a "Photo Reviews" carousel), not decoration, even though
      // there's no way to describe what's actually pictured in an arbitrary customer photo.
      var mediaAlt =
        (media.type === "VIDEO" ? "Video" : "Photo") +
        " from " +
        review.reviewerName +
        "'s review" +
        (review.product && review.product.name ? " of " + review.product.name : "");
      // The thumbnail, else the file itself — except for a video, whose file is a video, not a
      // picture. An <img> pointed at it showed a broken image and its alt text, so a video
      // with no thumbnail gets a dark tile with the play mark instead.
      var mediaSrc = media.thumbnailUrl || (media.type === "VIDEO" ? "" : media.url);
      html += mediaSrc
        ? '<div class="imagyn-carousel__media-wrap">' +
          '<img class="imagyn-carousel__media" src="' +
          escapeHtml(mediaSrc) +
          '" alt="' +
          escapeHtml(mediaAlt) +
          '"' +
          (media.width ? ' width="' + escapeHtml(media.width) + '"' : "") +
          (media.height ? ' height="' + escapeHtml(media.height) + '"' : "") +
          ' loading="lazy" />' +
          (media.type === "VIDEO" ? PLAY_ICON : "") +
          "</div>"
        : '<div class="imagyn-carousel__media-wrap imagyn-carousel__media-wrap--video-only" role="img" aria-label="' +
          escapeHtml(mediaAlt) +
          '">' +
          PLAY_ICON +
          "</div>";
    }

    html += '<div class="imagyn-carousel__content">';
    html += '<div class="imagyn-carousel__text">';

    // One deliberate hierarchy, matching the reading order a shopper actually wants: the
    // review itself first, then exactly one rating (the review's own — never a second,
    // unrelated rating; see collection-rating-badges.js's [class*="imagyn-"] exclusion guard
    // for a real cross-widget collision that used to inject a second one here), then who
    // wrote it, then what it's about. Grouped inside .imagyn-carousel__text (not the product
    // row) so this whole cluster — not just the excerpt — shares the centering treatment
    // .imagyn-component-carousel.css applies to non-media cards.
    if (review.title) {
      html += '<p class="imagyn-review-card__title">' + escapeHtml(review.title) + "</p>";
    }
    html += '<p class="imagyn-review-card__body">' + escapeHtml(review.content) + "</p>";

    if (settings.showRating) {
      html += '<span class="imagyn-review-card__stars" aria-hidden="true">' + renderStars(review.rating) + "</span>";
      html += '<span class="imagyn-visually-hidden">Rated ' + review.rating + " out of 5 stars</span>";
    }

    var identity = "";
    if (settings.showName) {
      identity += '<span class="imagyn-review-card__name">' + escapeHtml(review.reviewerName) + "</span>";
    }
    identity += renderVerifiedBadge(review);

    if (identity || settings.showDate) {
      html += '<div class="imagyn-review-card__header">';
      if (identity) {
        html += '<span class="imagyn-review-card__identity">' + identity + "</span>";
      }
      if (settings.showDate) {
        html += '<span class="imagyn-review-card__date">' + formatDate(review.createdAt) + "</span>";
      }
      html += "</div>";
    }
    html += "</div>";

    if (settings.showProduct && review.product) {
      var productUrl = review.product.handle ? "/products/" + encodeURIComponent(review.product.handle) : null;
      // The product thumbnail is its own dashboard switch (showProductImage), which this
      // renderer previously ignored: any product with a featuredImage got one whether or not
      // the merchant had asked for it.
      var productInner =
        (settings.showProductImage && review.product.featuredImage
          ? '<img class="imagyn-carousel__product-image" src="' + escapeHtml(review.product.featuredImage) + '" alt="" loading="lazy" />'
          : "") + '<span class="imagyn-carousel__product-name">' + escapeHtml(review.product.name) + "</span>";

      html += productUrl
        ? '<a class="imagyn-carousel__product" href="' + escapeHtml(productUrl) + '">' + productInner + "</a>"
        : '<div class="imagyn-carousel__product">' + productInner + "</div>";

      // The product's own real, aggregate rating (never a second rating for this review —
      // see the collision this widget already guards against elsewhere) — small, muted,
      // clearly subordinate metadata about the product, styled and positioned distinctly
      // from the review's own stars above. Real data from getPublicReviewSummaryBatch (the
      // same source the Collection Rating Badge uses), never shown if the product genuinely
      // has zero approved reviews.
      if (review.product.totalReviews > 0) {
        html +=
          '<div class="imagyn-carousel__product-rating">' +
          '<span aria-hidden="true">' + renderStars(review.product.averageRating) + "</span>" +
          '<span class="imagyn-carousel__product-rating-count">(' + review.product.totalReviews + ")</span>" +
          '<span class="imagyn-visually-hidden">This product has an average rating of ' +
          review.product.averageRating +
          " out of 5 from " +
          review.product.totalReviews +
          " review" + (review.product.totalReviews === 1 ? "" : "s") + "</span>" +
          "</div>";
      }
    }

    html += "</div></div></li>";
    return html;
  }

  // Shown immediately on init, replaced the moment real data (or the empty/error state)
  // arrives — approximates the real slide's shape (imagyn-component-skeleton.css's
  // reserved primitives, the same ones reviews-widget.js's renderSummarySkeleton already
  // uses) rather than a generic spinner, so there's no layout jump when content lands.
  function renderCarouselSkeleton(track) {
    var slide =
      '<li class="imagyn-carousel__slide" aria-hidden="true">' +
      '<div class="imagyn-review-card">' +
      '<div class="imagyn-skeleton imagyn-skeleton--title"></div>' +
      '<div class="imagyn-skeleton imagyn-skeleton--text" style="width:90%"></div>' +
      '<div class="imagyn-skeleton imagyn-skeleton--text" style="width:70%"></div>' +
      "</div>" +
      "</li>";
    track.innerHTML = slide + slide + slide;
  }

  // How many slides are actually visible at once right now — derived from real rendered
  // geometry (slide width + track gap), not re-read from the cards-per-breakpoint settings,
  // so it stays correct at any viewport width without duplicating the CSS media-query logic.
  function getVisibleCount(track) {
    var slide = track.querySelector(".imagyn-carousel__slide");
    if (!slide || !track.clientWidth) return 1;
    var slideWidth = slide.getBoundingClientRect().width;
    if (slideWidth <= 0) return 1;
    var gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return Math.max(1, Math.round((track.clientWidth + gap) / (slideWidth + gap)));
  }

  function initCarousel(container) {
    var heading = container.getAttribute("data-heading") || "";
    var limit = container.getAttribute("data-review-count") || "12";
    var settings = readSettings(container);
    // Only present when this block instance renders on a product page (see
    // review_carousel.liquid's data-product-id comment) — tells api.reviews.featured.tsx to
    // return that product's own AI summary instead of the store-wide one.
    var productId = container.getAttribute("data-product-id") || "";

    var viewport = container.querySelector("[data-imagyn-carousel-viewport]");
    var track = container.querySelector("[data-imagyn-carousel-track]");
    var controls = container.querySelector("[data-imagyn-carousel-controls]");
    var dotsContainer = container.querySelector("[data-imagyn-carousel-dots]");

    renderCarouselSkeleton(track);

    var fetchUrl = PROXY_PATH + "?limit=" + encodeURIComponent(limit);
    if (productId) {
      fetchUrl += "&productId=" + encodeURIComponent(productId);
    }

    fetch(fetchUrl, { headers: { Accept: "application/json" } })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("Request failed");
        }
        return response.json();
      })
      .then(function (data) {
        if (!data || !data.ok) {
          throw new Error((data && data.error) || "Unable to load reviews");
        }

        if (window.ImagynAppearance) {
          window.ImagynAppearance.apply(data.appearance, container);
        }

        // One style attribute, computed server-side by carouselSettings.shared.ts and shared
        // verbatim with the dashboard preview. Scoped to this container, so none of it can
        // leak into the merchant's theme.
        if (data.carouselCss) {
          container.style.cssText += ";" + data.carouselCss;
        }
        if (data.carousel) {
          settings = mergeCarouselSettings(readExplicitSettings(container), data.carousel);
          applyStructuralSettings(container, settings);
        }

        var reviews = data.reviews || [];

        // "Hide from this carousel": this widget's whole point is showcasing real photo/
        // video reviews, so a merchant can choose to only ever show reviews that actually
        // have media rather than mixing in text-only ones. Filtered here (not on the server)
        // since eligibility depends on this instance's own show_images/show_video settings.
        if (settings.noImageFallback === "hide") {
          reviews = reviews.filter(function (review) {
            return getEligibleMedia(review, settings).length > 0;
          });
        }

        // Empty state: hide the whole section rather than showing a fake/locked
        // placeholder — matches renderAiSummary's own convention in
        // reviews-widget.js.
        if (reviews.length === 0) {
          container.innerHTML = "";
          return;
        }

        if (heading) {
          var headingEl = document.createElement("p");
          headingEl.className = "imagyn-carousel__heading";
          headingEl.textContent = heading;
          container.insertBefore(headingEl, viewport);
        }

        if (settings.showSummary) {
          var summaryHtml = renderSummary(data.storeSummary);
          if (summaryHtml) {
            var summaryWrap = document.createElement("div");
            summaryWrap.innerHTML = summaryHtml;
            container.insertBefore(summaryWrap.firstChild, viewport);
          }
        }

        if (settings.showAiSummary) {
          var aiSummaryHtml = renderAiSummary(data.aiSummary);
          if (aiSummaryHtml) {
            var aiSummaryWrap = document.createElement("div");
            aiSummaryWrap.innerHTML = aiSummaryHtml;
            container.insertBefore(aiSummaryWrap.firstChild, viewport);
          }
        }

        track.innerHTML = reviews
          .map(function (review) {
            return renderSlide(review, settings);
          })
          .join("");

        // The track is the element that scrolls, and the cards hold nothing focusable, so a
        // keyboard user could never reach the reviews past the first page except through the
        // arrow buttons — which are optional. Focusable, the track scrolls with the arrow keys
        // natively; labelled, a screen reader says what it is.
        if (reviews.length > 1) {
          track.setAttribute("tabindex", "0");
          track.setAttribute("aria-label", heading ? heading + ", scrollable" : "Customer reviews, scrollable");
        }

        if (reviews.length <= 1) {
          return;
        }

        var reduceMotionBehavior = reduceMotion ? "auto" : "smooth";

        var scrollAmount = function () {
          var firstSlide = track.querySelector(".imagyn-carousel__slide");
          return firstSlide ? firstSlide.getBoundingClientRect().width + 16 : track.clientWidth * 0.8;
        };

        var goPrev = function () {
          track.scrollBy({ left: -scrollAmount(), behavior: reduceMotionBehavior });
        };
        var goNext = function () {
          // Wrap back to the start once scrolled (close enough to) the end — makes
          // autoplay loop indefinitely instead of stalling at the last card.
          var atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
          if (atEnd) {
            track.scrollTo({ left: 0, behavior: reduceMotionBehavior });
          } else {
            track.scrollBy({ left: scrollAmount(), behavior: reduceMotionBehavior });
          }
        };

        // One card per arrow key, the same step as the arrow buttons. Left to the browser,
        // mandatory scroll-snap turned a key press into a 16px nudge on a phone-width
        // carousel. No wrap-around here, unlike goNext: that suits autoplay, but a keyboard
        // user pressing Right at the end should stay at the end.
        track.addEventListener("keydown", function (event) {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            track.scrollBy({ left: scrollAmount(), behavior: reduceMotionBehavior });
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            goPrev();
          }
        });

        if (settings.showArrows) {
          controls.innerHTML =
            '<button type="button" class="imagyn-carousel__nav" data-imagyn-carousel-prev aria-label="Previous reviews">' + CHEVRON_LEFT + "</button>" +
            '<button type="button" class="imagyn-carousel__nav" data-imagyn-carousel-next aria-label="Next reviews">' + CHEVRON_RIGHT + "</button>";

          controls.querySelector("[data-imagyn-carousel-prev]").addEventListener("click", goPrev);
          controls.querySelector("[data-imagyn-carousel-next]").addEventListener("click", goNext);
        }

        // Pagination dots — one dot per "page" of currently-visible cards, not one per
        // review (a 12-review carousel showing 4 at a time is 3 pages, not 12 dots).
        // Recomputed on resize since the cards-per-breakpoint settings change how many
        // reviews make up a page at different viewport widths.
        if (settings.showDots) {
          var dotButtons = [];

          var renderDots = function () {
            var visibleCount = getVisibleCount(track);
            var pageCount = Math.max(1, Math.ceil(reviews.length / visibleCount));
            var html = "";
            for (var i = 0; i < pageCount; i++) {
              html +=
                '<button type="button" class="imagyn-carousel__dot" data-page="' + i + '" aria-label="Go to reviews page ' + (i + 1) + '"></button>';
            }
            dotsContainer.innerHTML = pageCount > 1 ? html : "";
            dotButtons = Array.prototype.slice.call(dotsContainer.querySelectorAll("[data-page]"));
            dotButtons.forEach(function (dot) {
              dot.addEventListener("click", function () {
                var page = Number(dot.getAttribute("data-page"));
                track.scrollTo({ left: page * track.clientWidth, behavior: reduceMotionBehavior });
              });
            });
            updateActiveDot();
          };

          var updateActiveDot = function () {
            if (!dotButtons.length || !track.clientWidth) return;
            var activePage = Math.round(track.scrollLeft / track.clientWidth);
            dotButtons.forEach(function (dot, index) {
              var isActive = index === activePage;
              dot.classList.toggle("imagyn-carousel__dot--active", isActive);
              if (isActive) {
                dot.setAttribute("aria-current", "true");
              } else {
                dot.removeAttribute("aria-current");
              }
            });
          };

          var scrollTicking = false;
          track.addEventListener(
            "scroll",
            function () {
              if (scrollTicking) return;
              scrollTicking = true;
              window.requestAnimationFrame(function () {
                updateActiveDot();
                scrollTicking = false;
              });
            },
            { passive: true },
          );

          renderDots();

          var resizeTimer;
          window.addEventListener("resize", function () {
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(renderDots, 150);
          });
        }

        // Autoplay never starts under prefers-reduced-motion, full stop — not just a
        // de-animated version of it (see the reduceMotion comment at the top of this
        // file). Pauses on hover/focus so a shopper reading a card doesn't have it
        // scroll out from under them mid-read; resumes when they move away.
        if (settings.autoplay && !reduceMotion) {
          var autoplayTimer = null;
          var startAutoplay = function () {
            if (autoplayTimer) return;
            autoplayTimer = window.setInterval(goNext, settings.autoplaySpeed * 1000);
          };
          var stopAutoplay = function () {
            window.clearInterval(autoplayTimer);
            autoplayTimer = null;
          };

          startAutoplay();
          container.addEventListener("pointerenter", stopAutoplay);
          container.addEventListener("pointerleave", startAutoplay);
          container.addEventListener("focusin", stopAutoplay);
          container.addEventListener("focusout", startAutoplay);
        }
      })
      .catch(function () {
        // Fails quietly — a broken/unavailable carousel disappears rather than showing an
        // error block on a homepage where a shopper has no write-a-review-style recovery
        // action available anyway (contrast reviews-widget.js's product-page error state,
        // which does show a message since that page's reviews are the primary content).
        container.innerHTML = "";
      });
  }

  function init() {
    var containers = document.querySelectorAll("[data-imagyn-carousel]");
    for (var i = 0; i < containers.length; i++) {
      initCarousel(containers[i]);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
