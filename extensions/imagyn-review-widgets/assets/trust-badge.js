(function () {
  // Same App Proxy convention as every other widget script — see shopify.app.toml's
  // [app_proxy] config (prefix "apps", subpath "reviews") and app/routes/api.reviews.trust.tsx.
  var PROXY_PATH = "/apps/reviews/trust";

  var renderStars = window.ImagynShared.renderStars;
  var escapeHtml = window.ImagynShared.escapeHtml;
  // Called through ImagynShared, never detached from it (see renderHistogram's own note).
  function renderHistogram(ratingCounts, options) {
    return window.ImagynShared.renderHistogram(ratingCounts, options);
  }
  var animateHistogramFills = window.ImagynShared.animateHistogramFills;

  var CERTIFIED_ICON =
    '<svg class="imagyn-trust-badge__certified-icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M10 1.5l2.34 1.4 2.72-.24 1.02 2.53 2.42 1.28-.68 2.66.68 2.66-2.42 1.28-1.02 2.53-2.72-.24L10 18.5l-2.34-1.4-2.72.24-1.02-2.53-2.42-1.28.68-2.66-.68-2.66 2.42-1.28 1.02-2.53 2.72.24z"/>' +
    '<path d="M7.2 10.2l1.8 1.8 3.8-3.8" stroke="var(--imagyn-color-surface,#fff)" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
    "</svg>";

  // The "Verified reviews" seal: eight dots from IMAGYN's own mark ringed around a tick, the
  // same drawing as the Trust Badge showcase artwork (app/components/widgets/artwork/
  // TrustBadgeArtwork.tsx). Large dots sit on the axes, small ones between them. Purely
  // decorative — the button's accessible name carries the meaning.
  var SEAL_MARK = (function () {
    var dots = "";
    for (var i = 0; i < 8; i++) {
      var angle = (i * Math.PI) / 4;
      var onAxis = i % 2 === 0;
      dots +=
        '<circle cx="' + (40 + Math.cos(angle) * 25).toFixed(2) + '" cy="' + (40 + Math.sin(angle) * 25).toFixed(2) +
        '" r="' + (onAxis ? 3.6 : 2.2) + '" class="imagyn-trust-seal__dot' + (onAxis ? "" : " imagyn-trust-seal__dot--minor") + '"/>';
    }
    return (
      '<svg class="imagyn-trust-seal__mark" viewBox="0 0 80 80" aria-hidden="true" focusable="false">' +
      '<circle cx="40" cy="40" r="40" class="imagyn-trust-seal__disc"/>' +
      dots +
      '<path d="M31 41l6 6 12-13" class="imagyn-trust-seal__tick"/>' +
      "</svg>"
    );
  })();

  var PILLAR_STATUS_LABEL = {
    met: "Met",
    not_met: "Not met",
    pending: "Calculating",
    needs_permission: "Pending",
  };

  // One shared modal instance for the page — same "lazily created, reused" convention as
  // reviews-widget.js's createLightbox. Accessible dialog: focus trapped while open, Escape
  // closes, focus restored to whatever badge opened it.
  var modalState = null;

  function createModal() {
    var overlay = document.createElement("div");
    overlay.className = "imagyn-modal-overlay";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="imagyn-modal" role="dialog" aria-modal="true" aria-label="Verified reviews and certification">' +
      '<button type="button" class="imagyn-modal__close" aria-label="Close">&times;</button>' +
      '<div data-imagyn-trust-modal-body></div>' +
      "</div>";
    document.body.appendChild(overlay);

    var closeBtn = overlay.querySelector(".imagyn-modal__close");
    var body = overlay.querySelector("[data-imagyn-trust-modal-body]");
    var lastFocusedElement = null;

    function getFocusable() {
      return Array.prototype.slice.call(
        overlay.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])'),
      );
    }

    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      var focusable = getFocusable();
      if (focusable.length === 0) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function open(html, triggerEl) {
      body.innerHTML = html;
      lastFocusedElement = triggerEl || document.activeElement;
      overlay.hidden = false;
      document.addEventListener("keydown", onKeyDown);
      closeBtn.focus();
      var fills = body.querySelectorAll("[data-target-fill]");
      if (fills.length > 0) animateHistogramFills(body);
    }

    function close() {
      overlay.hidden = true;
      document.removeEventListener("keydown", onKeyDown);
      body.innerHTML = "";
      if (lastFocusedElement && lastFocusedElement.focus) {
        lastFocusedElement.focus();
      }
    }

    closeBtn.addEventListener("click", close);
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) close();
    });

    return { open: open, close: close };
  }

  function getModal() {
    if (!modalState) modalState = createModal();
    return modalState;
  }

  // A check in the details panel: a mark whose shape (tick or open circle) carries the status
  // without relying on colour, the check's name, and what it requires in shopper terms.
  var PILLAR_MET_ICON =
    '<svg class="imagyn-trust-modal__pillar-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
    '<circle cx="10" cy="10" r="10" fill="currentColor"></circle>' +
    '<path d="M6 10.4 8.7 13 14 7.5" stroke="var(--imagyn-color-surface, #fff)" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"></path>' +
    "</svg>";
  var PILLAR_OPEN_ICON =
    '<svg class="imagyn-trust-modal__pillar-icon imagyn-trust-modal__pillar-icon--open" viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
    '<circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5"></circle>' +
    "</svg>";

  function renderPillarRow(pillar) {
    var met = pillar.status === "met";
    var metClass = met ? " imagyn-trust-modal__pillar-status--met" : "";
    return (
      '<li class="imagyn-trust-modal__pillar">' +
      (met ? PILLAR_MET_ICON : PILLAR_OPEN_ICON) +
      '<span class="imagyn-trust-modal__pillar-text">' +
      '<span class="imagyn-trust-modal__pillar-title">' + escapeHtml(pillar.title) + "</span>" +
      (pillar.criterion ? '<span class="imagyn-trust-modal__pillar-criterion">' + escapeHtml(pillar.criterion) + "</span>" : "") +
      "</span>" +
      '<span class="imagyn-trust-modal__pillar-status' + metClass + '">' +
      escapeHtml(pillar.statusLabel || PILLAR_STATUS_LABEL[pillar.status]) +
      "</span>" +
      "</li>"
    );
  }

  // "12 December 2026" in the shopper's own locale; null when the date is missing or invalid.
  function formatCheckedDate(iso) {
    if (!iso) return null;
    var date = new Date(iso);
    if (isNaN(date.getTime())) return null;
    try {
      return date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
    } catch (error) {
      return date.toDateString();
    }
  }

  // Whether the Imagyn Certified mark may show. `mark` ("certified", "at_risk" or "none") is the
  // current field; `certified` / `status` are read when an older response has no `mark`.
  function isCertifiedStore(trust) {
    if (trust.mark) return trust.mark === "certified" || trust.mark === "at_risk";
    return trust.certified === true || (trust.certified === undefined && trust.status === "certified");
  }

  function renderModalBody(data) {
    var trust = data.trust;
    var storeName = (data.store && data.store.name) || "This store";
    var isCertified = isCertifiedStore(trust);

    var html = '<div class="imagyn-trust-modal__header">';
    html += '<p class="imagyn-trust-modal__store">' + escapeHtml(storeName) + "</p>";
    if (isCertified) {
      html +=
        '<span class="imagyn-trust-badge__certified">' + CERTIFIED_ICON + "<span>Imagyn Certified</span></span>";
    }
    html += "</div>";

    html += '<div class="imagyn-trust-modal__stats">';
    html +=
      '<div><p class="imagyn-trust-modal__stat-value">' +
      trust.verifiedAverageRating.toFixed(1) +
      '</p><p class="imagyn-trust-modal__stat-label">Verified average rating</p></div>';
    html +=
      '<div><p class="imagyn-trust-modal__stat-value">' +
      trust.verifiedReviewCount +
      '</p><p class="imagyn-trust-modal__stat-label">Published verified reviews</p></div>';
    html += "</div>";

    // The same reviews as the two figures above: published, Verified Buyer only.
    html += '<p class="imagyn-trust-modal__section-title">Ratings from verified buyers</p>';
    html += renderHistogram(data.ratingDistribution || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }, { starLabels: true });

    // Certification is described only to shoppers of a store that holds it. A store that is not
    // certified shows its verified rating and nothing about certification.
    if (isCertified && trust.pillars && trust.pillars.length > 0) {
      var checked = formatCheckedDate(trust.lastCheckedAt);
      var deadline = formatCheckedDate(trust.graceEndsAt);
      html += '<p class="imagyn-trust-modal__section-title">Imagyn Certified</p>';
      if (trust.mark === "at_risk") {
        // Said plainly: the store holds the mark for a limited time while a requirement fails.
        html +=
          '<p class="imagyn-trust-modal__summary-text">This store was certified, but the latest check found a ' +
          "requirement that is no longer met. It keeps the mark" +
          (deadline ? " until " + escapeHtml(deadline) : " for a short grace period") +
          "; if the requirement is still not met then, the mark comes off.</p>";
      } else {
        html +=
          '<p class="imagyn-trust-modal__summary-text">This store meets all four requirements below. ' +
          "They are checked automatically every day, and the mark comes off the store if any stops being met.</p>";
      }
      html += '<ul class="imagyn-trust-modal__pillars">' + trust.pillars.map(renderPillarRow).join("") + "</ul>";
      html +=
        '<p class="imagyn-trust-modal__stat-label">' +
        (checked ? "Last checked " + escapeHtml(checked) + ". " : "") +
        "Imagyn Reviews is this store's reviews software. This is not a certification by Shopify, a government or an independent consumer body.</p>";
    }

    if (data.storeAiSummary) {
      html += '<p class="imagyn-trust-modal__section-title">What customers are saying</p>';
      html += '<p class="imagyn-trust-modal__summary-text">' + escapeHtml(data.storeAiSummary.summary) + "</p>";
      html +=
        '<p class="imagyn-trust-modal__stat-label">Based on ' +
        data.storeAiSummary.reviewCountUsed +
        (data.storeAiSummary.reviewCountUsed === 1 ? " approved review" : " approved reviews") +
        "</p>";

      var positives = data.storeAiSummary.positives || [];
      var negatives = data.storeAiSummary.negatives || [];
      if (positives.length > 0 || negatives.length > 0) {
        html += '<div class="imagyn-trust-modal__sentiment">';
        if (positives.length > 0) {
          html +=
            "<div><p class=\"imagyn-trust-modal__stat-label\">Loved</p><ul class=\"imagyn-trust-modal__sentiment-list\">" +
            positives.map(function (item) { return "<li>" + escapeHtml(item) + "</li>"; }).join("") +
            "</ul></div>";
        }
        if (negatives.length > 0) {
          html +=
            "<div><p class=\"imagyn-trust-modal__stat-label\">Watch out for</p><ul class=\"imagyn-trust-modal__sentiment-list\">" +
            negatives.map(function (item) { return "<li>" + escapeHtml(item) + "</li>"; }).join("") +
            "</ul></div>";
        }
        html += "</div>";
      }
    }

    if (data.media && data.media.length > 0) {
      html += '<p class="imagyn-trust-modal__section-title">Verified customer media</p>';
      html += '<div class="imagyn-trust-modal__media">';
      html += data.media
        .map(function (item) {
          var thumb = escapeHtml(item.thumbnailUrl || item.url);
          if (item.type === "VIDEO") {
            return (
              '<div class="imagyn-trust-modal__media-item"><video src="' + escapeHtml(item.url) +
              '" muted playsinline controls preload="metadata" aria-label="Verified customer video"></video></div>'
            );
          }
          return '<div class="imagyn-trust-modal__media-item"><img src="' + thumb + '" alt="Verified customer photo" loading="lazy"></div>';
        })
        .join("");
      html += "</div>";
    }

    html +=
      '<p class="imagyn-trust-modal__explainer"><strong>How reviews are verified.</strong> Imagyn Reviews marks a ' +
      "review Verified Buyer when the customer submits it from a review request sent for their order on this store. " +
      "The store can't add the mark itself. The rating and count shown here include published Verified Buyer reviews only.</p>";

    return html;
  }

  function countLabel(count) {
    return count + (count === 1 ? " verified review" : " verified reviews");
  }

  // The look a badge renders with: the app's saved settings (data.customization.trustBadge)
  // as the base, and a Theme Editor value on top only where the block emitted one — the
  // block emits an attribute only when the merchant changed it from the default, so a block
  // placed and never touched follows the app. Same precedence as the Review Carousel.
  var DEFAULTS = {
    design: "pill",
    style: "outline",
    size: "standard",
    starStyle: "filled",
    starColor: null,
    sealColor: null,
    showCertification: true,
    alignment: "left",
  };

  var ATTRIBUTES = {
    design: "data-design",
    style: "data-badge-style",
    size: "data-size",
    starStyle: "data-star-style",
    starColor: "data-star-color",
    sealColor: "data-seal-color",
    showCertification: "data-show-certification",
    alignment: "data-alignment",
  };

  function resolveLook(root, saved) {
    var look = {};
    for (var key in DEFAULTS) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) continue;
      var explicit = root.getAttribute(ATTRIBUTES[key]);
      var base = saved && saved[key] !== undefined && saved[key] !== null ? saved[key] : DEFAULTS[key];
      if (explicit === null || explicit === "") {
        look[key] = base;
      } else if (key === "showCertification") {
        look[key] = explicit !== "false";
      } else {
        look[key] = explicit;
      }
    }
    return look;
  }

  // The stylesheet styles the button, so the look goes on the button.
  function lookAttributes(look) {
    return (
      ' data-badge-style="' + escapeHtml(look.style) + '"' +
      ' data-size="' + escapeHtml(look.size) + '"' +
      ' data-star-style="' + escapeHtml(look.starStyle) + '"'
    );
  }

  // The Imagyn Certified seal. Rendered only for a store that is certified right now (see
  // renderBadge). Three lines: the claim, the verified figures behind it, and when it was checked.
  // The visible words stay in the accessible name; the star glyphs are hidden and spoken as a
  // rating instead.
  function renderSeal(trust, attributes) {
    var rating = trust.verifiedAverageRating.toFixed(1);
    var checked = formatCheckedDate(trust.lastCheckedAt);
    var figures = rating + " · " + countLabel(trust.verifiedReviewCount);

    return (
      '<button type="button" class="imagyn-trust-seal" data-imagyn-trust-badge-trigger aria-haspopup="dialog"' +
      attributes + ">" +
      SEAL_MARK +
      '<span class="imagyn-trust-seal__text">' +
      '<span class="imagyn-trust-seal__title">Imagyn Certified</span>' +
      '<span class="imagyn-trust-seal__rating">' +
      '<span class="imagyn-trust-seal__stars" aria-hidden="true">' + renderStars(trust.verifiedAverageRating) + "</span>" +
      '<span class="imagyn-visually-hidden">Rated ' + escapeHtml(rating) + " out of 5,</span>" +
      '<span class="imagyn-trust-seal__figures">' + escapeHtml(figures) + "</span>" +
      "</span>" +
      (checked ? '<span class="imagyn-trust-seal__subline">Checked ' + escapeHtml(checked) + "</span>" : "") +
      "</span>" +
      "</button>"
    );
  }

  function renderBadge(root, data) {
    var trust = data.trust;

    if (!trust || trust.paused || trust.verifiedReviewCount === 0) {
      root.setAttribute("hidden", "");
      return;
    }

    root.removeAttribute("hidden");

    var look = resolveLook(root, data.customization && data.customization.trustBadge);
    var isCertified = isCertifiedStore(trust);
    var attributes = lookAttributes(look);

    root.className = root.className.replace(/\bimagyn-trust-badge-wrap--(left|center|right)\b/g, "").trim() +
      " imagyn-trust-badge-wrap--" + look.alignment;
    if (look.starColor) root.style.setProperty("--imagyn-trust-badge-star-color", look.starColor);
    if (look.sealColor) root.style.setProperty("--imagyn-trust-seal-color", look.sealColor);

    // "Filled" paints the badge in the text colour. --imagyn-color-text defaults to
    // currentColor, which the filled rule itself turns white, so a store without a Brand
    // Studio text colour got white on white. Resolve the real ink once, as a concrete colour.
    var brandInk = getComputedStyle(root).getPropertyValue("--imagyn-color-text").trim();
    root.style.setProperty(
      "--imagyn-trust-ink",
      brandInk && brandInk !== "currentColor" ? brandInk : getComputedStyle(root).color,
    );

    // The seal is a certification claim, so it exists only while the store is certified and
    // the merchant shows certification. Anything else falls back to the pill, which states the
    // verified figures without claiming a certificate.
    var html;
    if (look.design === "seal" && isCertified && look.showCertification) {
      html = renderSeal(trust, attributes);
    } else {
      html =
        '<button type="button" class="imagyn-trust-badge" data-imagyn-trust-badge-trigger aria-haspopup="dialog"' +
        attributes + ">" +
        '<span class="imagyn-trust-badge__stars" aria-hidden="true">' + renderStars(trust.verifiedAverageRating) + "</span>" +
        '<span class="imagyn-trust-badge__rating">' + trust.verifiedAverageRating.toFixed(1) + "</span>" +
        '<span class="imagyn-trust-badge__count">(' + countLabel(trust.verifiedReviewCount) + ")</span>";
      if (isCertified && look.showCertification) {
        html += '<span class="imagyn-trust-badge__certified">' + CERTIFIED_ICON + "<span>Imagyn Certified</span></span>";
      }
      html += "</button>";
    }

    root.innerHTML = html;

    var trigger = root.querySelector("[data-imagyn-trust-badge-trigger]");
    trigger.addEventListener("click", function () {
      getModal().open(renderModalBody(data), trigger);
    });
  }

  function init(scope) {
    (scope || document)
      .querySelectorAll("[data-imagyn-trust-badge]:not([data-imagyn-trust-badge-initialized])")
      .forEach(function (root) {
        root.setAttribute("data-imagyn-trust-badge-initialized", "true");

        fetch(PROXY_PATH, { headers: { Accept: "application/json" } })
          .then(function (response) {
            if (!response.ok) throw new Error("Request failed");
            return response.json();
          })
          .then(function (data) {
            if (!data || !data.ok) throw new Error((data && data.error) || "Unable to load the trust badge");

            if (window.ImagynAppearance && data.appearance) {
              window.ImagynAppearance.apply(data.appearance);
            }

            renderBadge(root, data);
          })
          .catch(function () {
            root.setAttribute("hidden", "");
          });
      });
  }

  init();

  document.addEventListener("shopify:section:load", function (event) {
    init(event.target);
  });
})();
