(function () {
  // Independent of reviews-widget.js by design (the Reviews widget block is not modified
  // by this block). Same App Proxy path and public endpoint are reused, not duplicated —
  // this only reads the `summary`/`widget` portions of the existing GET /apps/reviews
  // response. Cross-block coordination with the write-review form (which lives inside the
  // separate Reviews widget block, positioned lower on the page) happens over two custom
  // events on `document` rather than any direct reference between the two blocks:
  //   - this block dispatches "imagyn:write-review-toggle" when its own trigger is clicked
  //   - reviews-widget.js dispatches "imagyn:write-review-state" ({expanded}) after acting
  //     on that, so this block's button can keep its own aria-expanded in sync.
  var PROXY_PATH = "/apps/reviews";

  // Shared with reviews-widget.js / collection-rating-badges.js via imagyn-appearance.js,
  // which every block already loads before its own script.
  var renderStars = window.ImagynShared.renderStars;

  // Matches reviews-widget.js's own reduced-motion check for its equivalent
  // scroll-into-view call — this badge's "scroll to reviews" action needs the same
  // guard, per STOREFRONT_DESIGN_SYSTEM.md §10 ("every transition... must have a
  // reduced-motion variant... enforced at the token level, not optional per component").
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function scrollToReviews() {
    var target = document.querySelector("[data-imagyn-reviews]");
    if (target) {
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
  }

  // In-app settings (data.customization.ratingBadge, saved under Widgets in the app). The
  // defaults are this badge's look before those settings existed.
  var LOOK_DEFAULTS = { size: "standard", alignment: "left", showCount: true, showWriteButton: true };

  function resolveLook(saved) {
    var look = {};
    for (var key in LOOK_DEFAULTS) {
      if (Object.prototype.hasOwnProperty.call(LOOK_DEFAULTS, key)) {
        look[key] = saved && saved[key] !== undefined ? saved[key] : LOOK_DEFAULTS[key];
      }
    }
    return look;
  }

  function render(root, summary, widgetSettings, emptyState, look) {
    var totalReviews = (summary && summary.totalReviews) || 0;
    var averageRating = (summary && summary.averageRating) || 0;

    var showStats = totalReviews > 0;
    var showEmptyText = totalReviews === 0 && emptyState === "show_text";
    // The write-review affordance stays available regardless of review count (matching
    // the widget's own "the Write a Review affordance stays fully present regardless of
    // review count" rule) — driven purely by the merchant's setting. Deliberately NOT
    // gated on "does a write-review form already exist in the DOM": this block's fetch
    // and the Reviews widget's own (independent) fetch/render can resolve in either order,
    // so that check was a timing race that could hide this trigger on a fast/cached
    // response. If a page genuinely has no Reviews widget at all, the dispatched toggle
    // event below just has no listener and is a silent no-op.
    var showWrite = (!widgetSettings || widgetSettings.showWriteReviewButton !== false) && look.showWriteButton !== false;

    if (!showStats && !showEmptyText && !showWrite) {
      root.setAttribute("hidden", "");
      return;
    }

    root.removeAttribute("hidden");
    root.setAttribute("data-size", look.size);
    root.setAttribute("data-alignment", look.alignment);

    var html = "";

    if (showStats) {
      var canScroll = !!document.querySelector("[data-imagyn-reviews]");
      var statsInner =
        '<span class="imagyn-rating-badge__stars" aria-hidden="true">' + renderStars(averageRating) + "</span>" +
        '<span class="imagyn-rating-badge__average">' + averageRating.toFixed(1) + "</span>" +
        (look.showCount !== false
          ? '<span class="imagyn-rating-badge__count">(' + totalReviews + (totalReviews === 1 ? " review" : " reviews") + ")</span>"
          : '<span class="imagyn-visually-hidden">from ' + totalReviews + (totalReviews === 1 ? " review" : " reviews") + "</span>");

      html += canScroll
        ? '<button type="button" class="imagyn-rating-badge__link" data-imagyn-badge-scroll>' + statsInner + "</button>"
        : '<span class="imagyn-rating-badge__link">' + statsInner + "</span>";
    } else if (showEmptyText) {
      html += '<span class="imagyn-rating-badge__empty">No reviews yet</span>';
    }

    if (showWrite) {
      if (showStats || showEmptyText) {
        html += '<span class="imagyn-summary__quickbar-divider" aria-hidden="true"></span>';
      }
      html +=
        '<button type="button" class="imagyn-summary__quickbar-write" data-imagyn-badge-write aria-expanded="false">' +
        "Write a review</button>";
    }

    root.innerHTML = html;

    var scrollBtn = root.querySelector("[data-imagyn-badge-scroll]");
    if (scrollBtn) {
      scrollBtn.addEventListener("click", scrollToReviews);
    }

    var writeBtn = root.querySelector("[data-imagyn-badge-write]");
    if (writeBtn) {
      writeBtn.addEventListener("click", function () {
        document.dispatchEvent(new CustomEvent("imagyn:write-review-toggle"));
      });
      document.addEventListener("imagyn:write-review-state", function (event) {
        writeBtn.setAttribute("aria-expanded", event.detail && event.detail.expanded ? "true" : "false");
      });
    }
  }

  function init(scope) {
    (scope || document).querySelectorAll("[data-imagyn-rating-badge]:not([data-imagyn-badge-initialized])").forEach(function (root) {
      root.setAttribute("data-imagyn-badge-initialized", "true");

      var productId = root.getAttribute("data-product-id");
      var emptyState = root.getAttribute("data-empty-state");
      var starColor = root.getAttribute("data-star-color");
      var textColor = root.getAttribute("data-text-color");

      if (starColor) root.style.setProperty("--imagyn-badge-star-color", starColor);
      if (textColor) root.style.setProperty("--imagyn-badge-text-color", textColor);

      if (!productId) {
        root.setAttribute("hidden", "");
        return;
      }

      var endpoint = PROXY_PATH + "?productId=" + encodeURIComponent(productId);

      fetch(endpoint, { headers: { Accept: "application/json" } })
        .then(function (response) {
          if (!response.ok) {
            throw new Error("Request failed");
          }
          return response.json();
        })
        .then(function (data) {
          if (!data || !data.ok) {
            throw new Error((data && data.error) || "Unable to load rating");
          }

          // Appearance System: applied at :root first (imagyn-appearance.js) so every
          // widget inherits it, then this badge's own legacy override variables are
          // re-applied from the same resolved tokens — rating-badge.css's
          // .imagyn-rating-badge__stars falls back straight to a hardcoded color, not
          // through --imagyn-color-star, so :root alone wouldn't reach it. The
          // merchant's own Theme Editor color settings (starColor/textColor read above)
          // are re-applied last so they still win locally over the store-wide default.
          if (window.ImagynAppearance) {
            window.ImagynAppearance.apply(data.appearance);
            if (data.appearance && data.appearance.colors) {
              root.style.setProperty("--imagyn-badge-star-color", data.appearance.colors.starColor);
              if (data.appearance.colors.textColor) {
                root.style.setProperty("--imagyn-badge-text-color", data.appearance.colors.textColor);
              }
            }
            if (starColor) root.style.setProperty("--imagyn-badge-star-color", starColor);
            if (textColor) root.style.setProperty("--imagyn-badge-text-color", textColor);
          }

          // A store that takes reviews only from review requests has no storefront form, so
          // this block offers no "Write a review" that would open nothing.
          var formOff = data.reviewForm && data.reviewForm.policy === "off";
          var widgetSettings = data.widget;
          if (formOff) {
            widgetSettings = {};
            for (var key in data.widget || {}) {
              if (Object.prototype.hasOwnProperty.call(data.widget, key)) widgetSettings[key] = data.widget[key];
            }
            widgetSettings.showWriteReviewButton = false;
          }
          render(root, data.summary, widgetSettings, emptyState, resolveLook(data.customization && data.customization.ratingBadge));
        })
        .catch(function () {
          root.setAttribute("hidden", "");
        });
    });
  }

  init();

  // Same Theme Editor compatibility mechanism as the Reviews widget block, kept in this
  // separate file so the two blocks stay fully independent.
  document.addEventListener("shopify:section:load", function (event) {
    init(event.target);
  });
})();
