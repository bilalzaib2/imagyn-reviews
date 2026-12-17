/*
 * Imagyn Reviews — Appearance System bridge.
 *
 * The one place that turns a store's resolved AppearanceTokens (app/services/
 * appearance.shared.ts) into real --imagyn-* CSS custom properties. Loaded once, before
 * each widget's own script tag (see the blocks/*.liquid files), and applied at
 * document.documentElement (:root) — not a per-widget root — so every current widget
 * (Reviews, Rating Badge, Collection Badges, Review Carousel, Store
 * Reviews) and every future one inherits it for free, with zero widget-specific plumbing.
 * Scale/density/radius math lives here, once, rather than being duplicated per widget script.
 *
 * Two current widgets need one extra step beyond this file: their own CSS has a
 * hardcoded fallback that doesn't chain through --imagyn-color-star (rating-badge.css's
 * .imagyn-rating-badge__stars, collection-rating-badges' own override variables), so
 * reviews-widget.js/rating-badge.js/collection-rating-badges.js each also set their own
 * legacy override variable from the same resolved tokens, immediately after calling
 * apply() here — see the "appearance" section of each of those files.
 *
 * FUTURE EXTENSION POINT (not implemented): true instant live-preview-to-a-real-tab would
 * have this file check a short-lived `?imagyn_preview=<token>` query param before falling
 * back to the fetched/saved value, paired with an in-memory SSE/long-poll endpoint the
 * admin's draft-edit form pushes into, keyed by that token — no DB writes until Save.
 *
 * Load imagyn-tokens.css before this file (this only overrides its custom properties,
 * never redefines the selector rules that consume them).
 */
(function () {
  // Verified Buyer seal: twelve shallow scallops around the centre of a 20x20 box.
  var VERIFIED_SEAL_PATH =
    "M12.15 1.98Q14.8 1.69 15.87 4.13Q18.31 5.2 18.02 7.85Q19.6 10 18.02 12.15Q18.31 14.8 15.87 15.87Q14.8 18.31 12.15 18.02Q10 19.6 7.85 18.02Q5.2 18.31 4.13 15.87Q1.69 14.8 1.98 12.15Q0.4 10 1.98 7.85Q1.69 5.2 4.13 4.13Q5.2 1.69 7.85 1.98Q10 0.4 12.15 1.98Z";
  // IMAGYN's mark (public/favicon.svg): a 3x3 grid of dots without its centre, larger on the
  // axes than at the corners. [cx, cy, r] in a 24x24 box.
  var IMAGYN_MARK_DOTS = [
    [12, 6.7, 1.8], [12, 17.3, 1.8], [6.7, 12, 1.8], [17.3, 12, 1.8],
    [6.7, 6.7, 1.2], [17.3, 6.7, 1.2], [6.7, 17.3, 1.2], [17.3, 17.3, 1.2],
  ];
  var poweredByMarks = 0;
  var BASE_FONT_SIZE = { xs: 12, sm: 13, base: 15, md: 17, lg: 20, xl: 26, "2xl": 34 };
  var BASE_SPACE_EM = { "3xs": 0.2, "2xs": 0.3, xs: 0.4, sm: 0.6, md: 1, lg: 1.5, xl: 2.5 };
  var BASE_SPACE_PX = { xs: 8, sm: 12, md: 16, lg: 24, xl: 40 };

  var DENSITY_MULTIPLIER = { compact: 0.75, balanced: 1, spacious: 1.35 };
  var CARD_SHADOW = {
    none: "none",
    subtle: "0 1px 2px rgba(0, 0, 0, 0.05)",
    medium: "0 2px 8px rgba(0, 0, 0, 0.06)",
  };
  var BUTTON_STYLE = {
    // A solid button's background must be a real, independently-resolving color, not
    // currentColor/--imagyn-color-text — this same element's `color` is set to a literal
    // white just below, and `background: currentColor` would resolve against THIS
    // element's own (white) color, not an ambient/inherited one, producing an invisible
    // white-on-white button. Outline/ghost don't have this problem: their background stays
    // literally "transparent", so their currentColor-based text/border can safely refer to
    // the ambient inherited color instead.
    solid: {
      background: "#111111",
      color: "var(--imagyn-color-surface, #ffffff)",
      borderColor: "transparent",
    },
    outline: {
      background: "transparent",
      color: "var(--imagyn-color-text, #111111)",
      borderColor: "var(--imagyn-color-text, #111111)",
    },
    ghost: {
      background: "transparent",
      color: "var(--imagyn-color-text, #111111)",
      borderColor: "transparent",
    },
  };

  function setVar(style, name, value) {
    if (value === null || value === undefined) return;
    style.setProperty(name, value);
  }

  function applyTypography(style, typography) {
    if (!typography) return;
    var scale = typeof typography.scale === "number" ? typography.scale : 1;
    for (var key in BASE_FONT_SIZE) {
      if (Object.prototype.hasOwnProperty.call(BASE_FONT_SIZE, key)) {
        setVar(style, "--imagyn-font-size-" + key, Math.round(BASE_FONT_SIZE[key] * scale) + "px");
      }
    }
    if (typography.letterSpacing) {
      setVar(style, "--imagyn-letter-spacing-tight", typography.letterSpacing === "normal" ? "0.02em" : "0.01em");
    }
    // Reserved seam for Brand Studio's future custom-font picker (appearance.shared.ts) —
    // unset/null leaves imagyn-tokens.css's own system-font stack untouched.
    if (typography.fontFamily) {
      setVar(style, "--imagyn-font-family", typography.fontFamily);
    }
  }

  function applyColors(style, colors) {
    if (!colors) return;
    setVar(style, "--imagyn-color-star", colors.starColor);
    setVar(style, "--imagyn-color-star-empty", colors.starEmptyColor);
    setVar(style, "--imagyn-color-border", colors.borderColor);
    setVar(style, "--imagyn-color-surface", colors.surfaceColor);
    if (colors.textColor) setVar(style, "--imagyn-color-text", colors.textColor);
  }

  function applySpacing(style, spacing) {
    if (!spacing) return;
    var multiplier = DENSITY_MULTIPLIER[spacing.density] || 1;
    for (var emKey in BASE_SPACE_EM) {
      if (Object.prototype.hasOwnProperty.call(BASE_SPACE_EM, emKey)) {
        setVar(style, "--imagyn-space-" + emKey, (BASE_SPACE_EM[emKey] * multiplier).toFixed(2) + "em");
      }
    }
    for (var pxKey in BASE_SPACE_PX) {
      if (Object.prototype.hasOwnProperty.call(BASE_SPACE_PX, pxKey)) {
        setVar(style, "--imagyn-space-px-" + pxKey, Math.round(BASE_SPACE_PX[pxKey] * multiplier) + "px");
      }
    }
  }

  function applyCorners(style, corners) {
    if (!corners || typeof corners.radius !== "number") return;
    // One slider drives all three: `radius` IS --imagyn-radius-md; sm/lg derive
    // proportionally (0.5x / 1.5x, the same ratio BASE_RADIUS used statically) so every
    // rounded surface stays in scale together. --imagyn-radius-full (pills) is deliberately
    // never scaled (STOREFRONT_DESIGN_SYSTEM.md §6 — pills stay 999px regardless).
    setVar(style, "--imagyn-radius-sm", Math.round(corners.radius * 0.5) + "px");
    setVar(style, "--imagyn-radius-md", Math.round(corners.radius) + "px");
    setVar(style, "--imagyn-radius-lg", Math.round(corners.radius * 1.5) + "px");
  }

  function applyBorders(style, borders) {
    if (!borders || typeof borders.width !== "number") return;
    setVar(style, "--imagyn-border-width", borders.width + "px");
  }

  function applyReviewCards(style, reviewCards, cards, borders) {
    if (!reviewCards) return;
    var borderWidth = borders && typeof borders.width === "number" ? borders.width : 1;
    var boxed = reviewCards.separator === "boxed";

    if (boxed) {
      // A fully-bounded card: border on all four sides, generous padding on every side,
      // real background/radius, and whatever shadow Card Appearance specifies.
      setVar(style, "--imagyn-review-card-border-width", borderWidth + "px");
      setVar(style, "--imagyn-review-card-padding", "var(--imagyn-space-px-lg, 24px)");
      setVar(style, "--imagyn-review-card-background", "var(--imagyn-color-surface, #ffffff)");
      setVar(style, "--imagyn-review-card-radius", "var(--imagyn-radius-md, 8px)");
      setVar(
        style,
        "--imagyn-review-card-shadow",
        CARD_SHADOW[(cards && cards.shadowIntensity) || "none"] || CARD_SHADOW.none,
      );
      return;
    }

    // Flat (the editorial default): a hairline top rule ("border") or no rule at all
    // ("spacing") — STOREFRONT_DESIGN_SYSTEM.md §16's "pick one, never both" choice — no
    // background, no radius, no shadow, matching the shipped Review Card redesign exactly.
    setVar(
      style,
      "--imagyn-review-card-border-width",
      (reviewCards.separator === "spacing" ? "0" : borderWidth) + "px 0px 0px 0px",
    );
    setVar(style, "--imagyn-review-card-padding", "var(--imagyn-space-px-xl, 40px) 0 0");
    setVar(style, "--imagyn-review-card-background", "transparent");
    setVar(style, "--imagyn-review-card-radius", "0px");
    setVar(style, "--imagyn-review-card-shadow", "none");
  }

  function applyButtons(style, buttons) {
    if (!buttons) return;
    // Consumed by the reserved .imagyn-btn primitive (imagyn-component-button.css) and by
    // the real, shipped primary CTAs: reviews-widget.css's .imagyn-reviews__submit (Write a
    // Review form) and imagyn-component-store-reviews.css's .imagyn-store-reviews__write
    // (Store Reviews widget) both consume these same three variables.
    var preset = BUTTON_STYLE[buttons.style] || BUTTON_STYLE.solid;
    setVar(style, "--imagyn-btn-background", preset.background);
    setVar(style, "--imagyn-btn-color", preset.color);
    setVar(style, "--imagyn-btn-border-color", preset.borderColor);
  }

  function applyLayout(style, layout) {
    if (!layout) return;
    if (layout.maxContentWidth) {
      setVar(style, "--imagyn-ratings-section-max-width", layout.maxContentWidth + "px");
    } else {
      style.removeProperty("--imagyn-ratings-section-max-width");
    }
  }

  // Unlike every other apply* helper, this needs the element itself (not just its .style) —
  // a CSS custom property alone can't express "is there a logo at all," so a
  // data-imagyn-logo attribute toggles the .imagyn-summary__logo slot's visibility in CSS
  // (imagyn-component-summary.css), while the property itself supplies the actual image.
  function applyImages(root, images) {
    var logoUrl = images && images.logoUrl;
    if (logoUrl) {
      root.style.setProperty("--imagyn-logo-url", 'url("' + String(logoUrl).replace(/"/g, '\\"') + '")');
      root.setAttribute("data-imagyn-logo", "true");
    } else {
      root.style.removeProperty("--imagyn-logo-url");
      root.removeAttribute("data-imagyn-logo");
    }
  }

  function applyAnimation(style, animation) {
    if (!animation) return;
    if (animation.motion === "reduced") {
      setVar(style, "--imagyn-duration-fast", "0ms");
      setVar(style, "--imagyn-duration-base", "0ms");
      setVar(style, "--imagyn-duration-slow", "0ms");
    } else {
      style.removeProperty("--imagyn-duration-fast");
      style.removeProperty("--imagyn-duration-base");
      style.removeProperty("--imagyn-duration-slow");
    }
  }

  window.ImagynAppearance = {
    // `target` defaults to :root so every widget inherits the same values with no
    // per-widget code; the admin preview iframe passes its own scoped container instead
    // so draft edits never leak outside the preview frame.
    apply: function (tokens, target) {
      if (!tokens) return;
      var root = target || document.documentElement;
      var style = root.style;

      applyTypography(style, tokens.typography);
      applyColors(style, tokens.colors);
      applySpacing(style, tokens.spacing);
      applyCorners(style, tokens.corners);
      applyBorders(style, tokens.borders);
      applyReviewCards(style, tokens.reviewCards, tokens.cards, tokens.borders);
      applyButtons(style, tokens.buttons);
      applyLayout(style, tokens.layout);
      applyAnimation(style, tokens.animation);
      applyImages(root, tokens.images);
      // tokens.stars: reserved category, no independent tokens yet.
    },
  };

  // Small render helpers shared across reviews-widget.js / rating-badge.js /
  // collection-rating-badges.js — all three already load this file before their own
  // script (see the blocks/*.liquid files), so this rides along on that existing load
  // rather than needing a fourth shared script file.
  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value === null || value === undefined ? "" : String(value);
    return div.innerHTML;
  }

  window.ImagynShared = {
    // Each star is its own element so the filled and unfilled glyphs can take different
    // colours. They could not before: both inherited --imagyn-color-star from the row, which
    // left --imagyn-color-star-empty set by applyColors() below but read by no CSS rule at
    // all — a dead Brand Studio control, and a 4-star rating that differed from a 5-star one
    // only by the thin outline of one glyph.
    renderStars: function (rating) {
      var full = Math.round(rating);
      var stars = "";
      for (var i = 0; i < 5; i++) {
        stars += i < full
          ? '<span class="imagyn-star">★</span>'
          : '<span class="imagyn-star imagyn-star--empty">☆</span>';
      }
      return stars;
    },
    // Five-row rating breakdown (imagyn-component-histogram.css) — bars start at 0% and are
    // animated to their target width via the returned `animate` callback right after
    // insertion (see reviews-widget.js's own animateHistogramFills, which this mirrors), so
    // any new widget consuming this gets the same "skeleton-to-content" motion for free
    // instead of reimplementing it. New consumers only (store-reviews.js) — the Product
    // Reviews Widget keeps its own already-shipped, already-tested copy of this exact
    // function untouched rather than risking a refactor of a mature, heavily-used file for
    // zero behavioral change.
    //
    // `options.starLabels` (opt-in, default off) swaps the plain numeral row label for real
    // star glyphs (e.g. "★★★★★") — added for store-reviews.js's wider distribution rows,
    // where a numeral-only label read as too quiet for a section meant to visually prove
    // the rating, not just log it. Off by default so this stays a strict addition, never a
    // behavior change for the sole existing caller if it were ever passed no options.
    renderHistogram: function (ratingCounts, options) {
      var starLabels = !!(options && options.starLabels);
      var maxCount = 0;
      for (var star = 1; star <= 5; star++) {
        if (ratingCounts[star] > maxCount) maxCount = ratingCounts[star];
      }

      var rows = "";
      for (var value = 5; value >= 1; value--) {
        var count = ratingCounts[value] || 0;
        var fillPercent = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
        // Not `this.renderStars`: a caller holding this function in a variable (trust-badge.js
        // did) calls it without a receiver, which threw and left the Trust Badge's details
        // panel empty on every live store.
        var label = starLabels ? window.ImagynShared.renderStars(value) : String(value);

        rows +=
          '<div class="imagyn-histogram__row">' +
          '<span class="imagyn-histogram__label' + (starLabels ? " imagyn-histogram__label--stars" : "") + '" aria-hidden="true">' + label + "</span>" +
          '<span class="imagyn-histogram__track">' +
          '<span class="imagyn-histogram__fill" aria-hidden="true" data-target-fill="' + fillPercent +
          '" style="--imagyn-histogram-fill: 0%"></span>' +
          "</span>" +
          '<span class="imagyn-histogram__count" aria-hidden="true">' + count + "</span>" +
          '<span class="imagyn-visually-hidden">' +
          value + (value === 1 ? " star" : " stars") + ": " + count + (count === 1 ? " review" : " reviews") +
          "</span>" +
          "</div>";
      }

      return (
        '<div class="imagyn-histogram' + (starLabels ? " imagyn-histogram--star-labels" : "") + '">' + rows + "</div>"
      );
    },
    // Pairs with renderHistogram — call once, right after the returned markup is inserted
    // into the document. Same double-rAF technique as reviews-widget.js's
    // animateHistogramFills, and a no-op under prefers-reduced-motion (the transition itself
    // is disabled via CSS there, so this just jumps straight to the final width).
    animateHistogramFills: function (root) {
      var fills = root.querySelectorAll("[data-target-fill]");
      if (fills.length === 0) return;

      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          for (var i = 0; i < fills.length; i++) {
            fills[i].style.setProperty("--imagyn-histogram-fill", fills[i].getAttribute("data-target-fill") + "%");
          }
        });
      });
    },
    // The one "Verified Buyer" mark every widget that shows a review uses: a scalloped seal with
    // a check, from the same seal family as the Imagyn Certified mark, and the label, never the
    // icon alone. The caller decides eligibility (review.verifiedPurchase plus its own show
    // setting); this only draws it. verifiedIcon(className) is the bare mark, for widgets that
    // lay the label out themselves (floating reviews, video carousel).
    verifiedIcon: function (className) {
      return (
        '<svg class="' + className + '" viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
        '<path d="' + VERIFIED_SEAL_PATH + '" fill="currentColor"></path>' +
        '<path d="M6.3 10.3 8.8 12.8 13.8 7.6" stroke="var(--imagyn-color-surface, #fff)" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"></path>' +
        "</svg>"
      );
    },
    renderVerifiedBuyer: function () {
      return (
        '<span class="imagyn-review-card__verified">' +
        window.ImagynShared.verifiedIcon("imagyn-review-card__verified-icon") +
        '<span class="imagyn-review-card__verified-label">Verified Buyer</span>' +
        "</span>"
      );
    },
    // "Powered by Imagyn Reviews": the platform's attribution, once per widget and never inside
    // a review card. The mark is the Imagyn Certified seal's family: a disc with IMAGYN's own
    // eight dots cut out of it (a mask, not painted dots), drawn in currentColor so it reads on
    // light and dark sections alike. The server decides whether a store shows it
    // (payload.branding.poweredBy); compact drops the "Powered by" words for tight spaces.
    renderPoweredBy: function (options) {
      var compact = options && options.compact;
      var dots = "";
      for (var i = 0; i < IMAGYN_MARK_DOTS.length; i++) {
        var dot = IMAGYN_MARK_DOTS[i];
        dots += '<circle cx="' + dot[0] + '" cy="' + dot[1] + '" r="' + dot[2] + '" fill="#000"></circle>';
      }
      poweredByMarks += 1;
      var maskId = "imagyn-powered-by-mask-" + poweredByMarks;
      return (
        '<div class="imagyn-powered-by' + (compact ? " imagyn-powered-by--compact" : "") + '" data-imagyn-powered-by>' +
        '<a class="imagyn-powered-by__link" href="https://reviews.imagyn.co/?utm_source=storefront&amp;utm_medium=powered_by" target="_blank" rel="noopener">' +
        '<svg class="imagyn-powered-by__mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<mask id="' + maskId + '"><rect width="24" height="24" fill="#fff"></rect>' + dots + "</mask>" +
        '<circle cx="12" cy="12" r="12" fill="currentColor" mask="url(#' + maskId + ')"></circle>' +
        "</svg>" +
        '<span class="imagyn-powered-by__text">' +
        (compact ? "" : '<span class="imagyn-powered-by__lead">Powered by </span>') +
        '<span class="imagyn-powered-by__name">Imagyn Reviews</span>' +
        "</span>" +
        "</a>" +
        "</div>"
      );
    },
    // Puts the attribution at the end of a widget's root when its payload says this store shows
    // it, and takes it away when it does not. Safe to call on every re-render.
    syncPoweredBy: function (root, payload, options) {
      if (!root) return;
      var existing = root.querySelector("[data-imagyn-powered-by]");
      var show = Boolean(payload && payload.branding && payload.branding.poweredBy);
      if (!show) {
        if (existing) existing.parentNode.removeChild(existing);
        return;
      }
      if (existing) return;
      root.insertAdjacentHTML("beforeend", window.ImagynShared.renderPoweredBy(options));
    },
    // Disclosure for a review that earned a Review Reward (the review's `rewarded` flag). Plain
    // words, no icon: an incentive must be stated, not decorated. Same line on every widget.
    renderRewardNote: function (review) {
      return review && review.rewarded
        ? '<p class="imagyn-review-card__reward">Received a reward for this review</p>'
        : "";
    },
    // The "Loved" and "Could improve" lists stored with an AI summary (its positives and
    // negatives, generated from the same approved reviews). Draws only what exists: an empty
    // list is left out, and with both empty this returns nothing — never placeholder insight.
    renderAiInsights: function (positives, negatives) {
      function list(title, items, modifier) {
        if (!items || !items.length) return "";
        var html = '<div class="imagyn-ai-insights__group imagyn-ai-insights__group--' + modifier + '">';
        html += '<p class="imagyn-ai-insights__title">' + title + "</p><ul class=\"imagyn-ai-insights__list\">";
        for (var i = 0; i < items.length; i++) {
          html += "<li>" + escapeHtml(String(items[i])) + "</li>";
        }
        return html + "</ul></div>";
      }
      var body = list("Loved", positives, "loved") + list("Could improve", negatives, "improve");
      return body ? '<div class="imagyn-ai-insights">' + body + "</div>" : "";
    },
    // One setting's value: a Theme Editor attribute when the block emitted one (blocks emit a
    // setting only when the merchant changed it from its default), else the app's saved value
    // (Widgets in the app), else the default. The default's type decides how the attribute is
    // read: "false" is the only false boolean, a number must parse.
    resolveSetting: function (root, attribute, saved, fallback) {
      var base = saved === undefined || saved === null ? fallback : saved;
      var explicit = root.getAttribute(attribute);
      if (explicit === null || explicit === "") return base;
      if (typeof fallback === "boolean") return explicit !== "false";
      if (typeof fallback === "number") {
        var number = Number(explicit);
        return isFinite(number) ? number : base;
      }
      return explicit;
    },
    escapeHtml: escapeHtml,
  };
})();
