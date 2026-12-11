(function () {
  "use strict";

  // Imagyn Reviews — Video Reviews Carousel (Pro).
  //
  // Renders real, approved customer video reviews from
  // app/routes/api.reviews.video-carousel.tsx. That endpoint is the Pro gate: on a store
  // without the entitlement it returns `locked: true` and an empty list, and this script
  // then renders nothing. There is no client-side entitlement flag to tamper with.
  //
  // Playback policy, deliberately conservative:
  //  - No autoplay, ever. Video starts only on an explicit user action.
  //  - Only one video plays at a time; starting one pauses the rest.
  //  - A video that scrolls out of view pauses itself.
  //  - `src` is attached on first play, not at render. Posters are all that load on first
  //    paint, so a carousel of twelve videos costs twelve images, not twelve video streams.

  var PROXY_PATH = "/apps/reviews/video-carousel";

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value === null || value === undefined ? "" : String(value);
    return div.innerHTML;
  }

  function truncate(value, max) {
    var text = String(value || "");
    if (text.length <= max) return text;
    return text.slice(0, max).replace(/\s+\S*$/, "") + "…";
  }

  // Mirrors ImagynShared.renderStars exactly, including the per-star elements that let the
  // unfilled glyph take --imagyn-color-star-empty (imagyn-utilities.css).
  function renderStars(rating) {
    var full = Math.round(rating);
    var stars = "";
    for (var i = 0; i < 5; i++) {
      stars += i < full
        ? '<span class="imagyn-star">★</span>'
        : '<span class="imagyn-star imagyn-star--empty">☆</span>';
    }
    return stars;
  }

  // ------------------------------------------------------------------ card markup

  // Same check disc and words as every other widget's Verified Buyer mark, under this block's
  // own class names (it does not load the review-card stylesheet).
  var VERIFIED_BUYER =
    '<span class="imagyn-vcarousel__verified">' +
    '<svg class="imagyn-vcarousel__verified-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
    '<circle cx="10" cy="10" r="10" fill="currentColor"></circle>' +
    '<path d="M6 10.4 8.7 13 14 7.5" stroke="var(--imagyn-color-surface, #fff)" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"></path>' +
    "</svg>Verified Buyer</span>";

  function renderCard(review, options, index) {
    var video = review.media && review.media[0];
    if (!video) return "";

    // A frame of the video itself, or nothing: the card's dark media tile and play mark stand in
    // until it plays. The product's photo was used here before, which showed a shopper a still
    // that the video would not contain. The product image still appears in the product row.
    var poster = video.thumbnailUrl || null;

    // The <li> keeps its list role (a list's children must be list items); the slide semantics
    // sit on the card inside it.
    var html = '<li class="imagyn-vcarousel__slide">';
    html += '<article class="imagyn-vcarousel__card" aria-roledescription="slide">';

    // Media. The <video> carries no src until play — see attachAndPlay.
    html += '<div class="imagyn-vcarousel__media">';
    html +=
      '<video class="imagyn-vcarousel__video" preload="none" playsinline controls ' +
      'data-imagyn-video data-src="' + escapeHtml(video.url) + '"' +
      (poster ? ' poster="' + escapeHtml(poster) + '"' : "") +
      // Labelled for screen readers by the reviewer + product this video belongs to, rather
      // than an anonymous "video" node.
      ' aria-label="' + escapeHtml("Video review of " + review.product.name + " by " + review.reviewerName) + '"' +
      "></video>";
    html +=
      '<button type="button" class="imagyn-vcarousel__play" data-imagyn-play ' +
      'aria-label="' + escapeHtml("Play video review by " + review.reviewerName) + '">' +
      '<span class="imagyn-vcarousel__play-icon" aria-hidden="true"></span>' +
      "</button>";
    // Replaces the player in place if the source fails, so a dead CDN URL degrades to a
    // readable card instead of a browser's broken-media chrome.
    html += '<p class="imagyn-vcarousel__media-error" data-imagyn-media-error hidden>This video isn’t available right now.</p>';
    html += "</div>";

    html += '<div class="imagyn-vcarousel__body">';

    if (options.showRating) {
      html +=
        // Spoken through visually-hidden text: aria-label is not permitted on a <p>.
        '<p class="imagyn-vcarousel__rating">' +
        '<span aria-hidden="true">' + renderStars(review.rating) + "</span>" +
        '<span class="imagyn-visually-hidden">' + escapeHtml(review.rating + " out of 5 stars") + "</span></p>";
    }

    if (options.showText && review.content) {
      html += '<p class="imagyn-vcarousel__text">' + escapeHtml(truncate(review.content, options.textLength)) + "</p>";
    }
    // Shown even when the review text is switched off: the disclosure is not optional.
    html += (window.ImagynShared.renderRewardNote ? window.ImagynShared.renderRewardNote(review) : "");

    if (options.showName || (options.showVerified && review.verifiedPurchase)) {
      html += '<p class="imagyn-vcarousel__meta">';
      if (options.showName) {
        html += '<span class="imagyn-vcarousel__name">' + escapeHtml(review.reviewerName) + "</span>";
      }
      // Rendered only when the review is genuinely verified against a real order — the
      // merchant's toggle can hide the badge but can never add it to an unverified review.
      if (options.showVerified && review.verifiedPurchase) {
        html += VERIFIED_BUYER;
      }
      html += "</p>";
    }

    if (options.showProduct && review.product && review.product.name) {
      var productInner = "";
      if (options.showProductImage && review.product.featuredImage) {
        productInner +=
          '<img class="imagyn-vcarousel__product-image" src="' + escapeHtml(review.product.featuredImage) +
          '" alt="" loading="lazy" width="32" height="32" />';
      }
      productInner += '<span class="imagyn-vcarousel__product-name">' + escapeHtml(review.product.name) + "</span>";

      html += review.product.handle
        ? '<a class="imagyn-vcarousel__product" href="/products/' + escapeHtml(review.product.handle) + '">' + productInner + "</a>"
        : '<p class="imagyn-vcarousel__product">' + productInner + "</p>";
    }

    // Opens the viewer: the video uncropped beside the whole review. The card text is cut at
    // textLength, so this is also the only way to read a long review.
    html +=
      '<button type="button" class="imagyn-vcarousel__expand" data-imagyn-expand data-index="' + index + '" aria-haspopup="dialog">' +
      escapeHtml("Watch and read the full review") +
      '<span class="imagyn-visually-hidden"> by ' + escapeHtml(review.reviewerName) + "</span></button>";

    html += "</div></article></li>";
    return html;
  }

  // ------------------------------------------------------------------ viewer

  // A dialog for one video review: the video as filmed (not cropped to the card's shape), the
  // full text, who wrote it and the product, with previous and next. Created once per carousel
  // and appended to <body>, so no theme container can clip or stack over it.
  function createViewer(root, reviews, options) {
    var overlay = document.createElement("div");
    overlay.className = "imagyn-vviewer";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="imagyn-vviewer__dialog" role="dialog" aria-modal="true" tabindex="-1">' +
      '<button type="button" class="imagyn-vviewer__close" data-imagyn-viewer-close aria-label="Close">&times;</button>' +
      '<div class="imagyn-vviewer__media"><video class="imagyn-vviewer__video" controls playsinline preload="metadata"></video>' +
      '<p class="imagyn-vviewer__error" hidden>This video isn’t available right now.</p></div>' +
      '<div class="imagyn-vviewer__body" data-imagyn-viewer-body></div>' +
      '<div class="imagyn-vviewer__nav">' +
      '<button type="button" class="imagyn-vviewer__step" data-imagyn-viewer-prev aria-label="Previous video review">←</button>' +
      '<span class="imagyn-vviewer__count" data-imagyn-viewer-count aria-live="polite"></span>' +
      '<button type="button" class="imagyn-vviewer__step" data-imagyn-viewer-next aria-label="Next video review">→</button>' +
      "</div></div>";
    // The carousel's colour scheme carries over to the dialog.
    overlay.setAttribute("data-color-scheme", root.getAttribute("data-color-scheme") || "inherit");
    document.body.appendChild(overlay);

    var dialog = overlay.querySelector(".imagyn-vviewer__dialog");
    var video = overlay.querySelector(".imagyn-vviewer__video");
    var error = overlay.querySelector(".imagyn-vviewer__error");
    var body = overlay.querySelector("[data-imagyn-viewer-body]");
    var count = overlay.querySelector("[data-imagyn-viewer-count]");
    var prev = overlay.querySelector("[data-imagyn-viewer-prev]");
    var next = overlay.querySelector("[data-imagyn-viewer-next]");
    var current = 0;
    var opener = null;
    var previousOverflow = "";

    function show(index) {
      current = (index + reviews.length) % reviews.length;
      var review = reviews[current];
      var media = review.media && review.media[0];

      video.pause();
      error.hidden = true;
      video.removeAttribute("poster");
      if (media && media.thumbnailUrl) video.setAttribute("poster", media.thumbnailUrl);
      video.setAttribute("src", media ? media.url : "");
      video.setAttribute("aria-label", "Video review of " + review.product.name + " by " + review.reviewerName);
      dialog.setAttribute("aria-label", "Video review by " + review.reviewerName);

      var html = "";
      html +=
        '<p class="imagyn-vviewer__rating"><span aria-hidden="true">' + renderStars(review.rating) + "</span>" +
        '<span class="imagyn-visually-hidden">' + escapeHtml(review.rating + " out of 5 stars") + "</span></p>";
      if (review.title) html += '<p class="imagyn-vviewer__title">' + escapeHtml(review.title) + "</p>";
      if (review.content) html += '<p class="imagyn-vviewer__text">' + escapeHtml(review.content) + "</p>";
      html += window.ImagynShared.renderRewardNote ? window.ImagynShared.renderRewardNote(review) : "";
      html += '<p class="imagyn-vviewer__meta"><span class="imagyn-vviewer__name">' + escapeHtml(review.reviewerName) + "</span>";
      if (options.showVerified && review.verifiedPurchase) {
        html += VERIFIED_BUYER;
      }
      html += "</p>";
      if (review.product && review.product.name) {
        html += review.product.handle
          ? '<a class="imagyn-vviewer__product" href="/products/' + escapeHtml(review.product.handle) + '">' +
            escapeHtml(review.product.name) + "</a>"
          : '<p class="imagyn-vviewer__product">' + escapeHtml(review.product.name) + "</p>";
      }
      body.innerHTML = html;

      var many = reviews.length > 1;
      prev.hidden = !many;
      next.hidden = !many;
      count.textContent = many ? current + 1 + " of " + reviews.length : "";
    }

    function focusable() {
      return Array.prototype.slice.call(dialog.querySelectorAll("button:not([hidden]), a[href], video, [tabindex]:not([tabindex='-1'])"));
    }

    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      // Arrow keys step between reviews, except where the video has focus and uses them to seek.
      if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && event.target !== video && reviews.length > 1) {
        event.preventDefault();
        show(current + (event.key === "ArrowRight" ? 1 : -1));
        return;
      }
      if (event.key !== "Tab") return;
      var items = focusable();
      if (items.length === 0) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function open(index, trigger) {
      opener = trigger || document.activeElement;
      pauseAll(root, null);
      show(index);
      overlay.hidden = false;
      previousOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      document.addEventListener("keydown", onKeyDown);
      dialog.focus();
      // The shopper asked to watch, so it plays. A browser that refuses is left with controls.
      var playing = video.play();
      if (playing && typeof playing.catch === "function") playing.catch(function () {});
    }

    function close() {
      video.pause();
      video.removeAttribute("src");
      video.load();
      overlay.hidden = true;
      document.documentElement.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      if (opener && opener.focus) opener.focus();
    }

    video.addEventListener("error", function () {
      if (video.getAttribute("src")) error.hidden = false;
    });
    overlay.querySelector("[data-imagyn-viewer-close]").addEventListener("click", close);
    prev.addEventListener("click", function () {
      show(current - 1);
    });
    next.addEventListener("click", function () {
      show(current + 1);
    });
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) close();
    });

    return { open: open };
  }

  // ------------------------------------------------------------------ playback

  function pauseAll(root, except) {
    root.querySelectorAll("[data-imagyn-video]").forEach(function (video) {
      if (video !== except && !video.paused) {
        video.pause();
      }
      if (video !== except) {
        var card = video.closest(".imagyn-vcarousel__media");
        if (card) card.removeAttribute("data-playing");
      }
    });
  }

  function attachAndPlay(root, video) {
    // Only one stream at a time, and never more than the one the shopper asked for.
    pauseAll(root, video);

    if (!video.getAttribute("src")) {
      video.setAttribute("src", video.getAttribute("data-src") || "");
    }

    var media = video.closest(".imagyn-vcarousel__media");
    var play = video.play();
    if (play && typeof play.catch === "function") {
      play.catch(function () {
        // Autoplay policy, a codec the browser can't decode, or a dead URL — all of which
        // should surface as a readable message rather than a stuck spinner.
        if (media) {
          media.removeAttribute("data-playing");
          var error = media.querySelector("[data-imagyn-media-error]");
          if (error) error.hidden = false;
        }
      });
    }
    if (media) media.setAttribute("data-playing", "true");
  }

  // ------------------------------------------------------------------ carousel

  function setupCarousel(root, viewport, track, options) {
    var slides = Array.prototype.slice.call(track.children);
    if (slides.length === 0) return;

    var controls = root.querySelector("[data-imagyn-vcarousel-controls]");
    var dots = root.querySelector("[data-imagyn-vcarousel-dots]");

    function pageWidth() {
      return viewport.clientWidth;
    }

    function currentIndex() {
      var width = pageWidth();
      return width > 0 ? Math.round(viewport.scrollLeft / width) : 0;
    }

    function scrollToPage(index) {
      viewport.scrollTo({
        left: index * pageWidth(),
        // Honouring prefers-reduced-motion here matters more than usual: this is a wide
        // horizontal translation, the exact motion the setting exists to suppress.
        behavior: reduceMotion ? "auto" : "smooth",
      });
    }

    // Recomputed before every arrow or key press as well as on resize: it was only measured
    // inside renderDots, so with dots turned off it stayed 1 and the arrows could not move.
    var pageCount = 1;
    function recalcPages() {
      var width = pageWidth();
      pageCount = width > 0 ? Math.max(1, Math.ceil(track.scrollWidth / width)) : 1;
    }

    if (options.showArrows) {
      controls.hidden = false;
      controls.innerHTML =
        '<button type="button" class="imagyn-vcarousel__arrow" data-dir="prev" aria-label="Previous video reviews">←</button>' +
        '<button type="button" class="imagyn-vcarousel__arrow" data-dir="next" aria-label="Next video reviews">→</button>';

      controls.addEventListener("click", function (event) {
        var button = event.target.closest("[data-dir]");
        if (!button) return;
        recalcPages();
        var next = currentIndex() + (button.getAttribute("data-dir") === "next" ? 1 : -1);
        scrollToPage(Math.max(0, Math.min(pageCount - 1, next)));
      });
    }

    function renderDots() {
      if (!options.showDots) return;
      recalcPages();
      if (pageCount < 2) {
        dots.hidden = true;
        return;
      }
      dots.hidden = false;
      var active = currentIndex();
      var html = "";
      for (var i = 0; i < pageCount; i++) {
        html +=
          '<button type="button" class="imagyn-vcarousel__dot" data-page="' + i + '"' +
          ' aria-label="' + "Go to page " + (i + 1) + " of " + pageCount + '"' +
          (i === active ? ' aria-current="true"' : "") +
          "></button>";
      }
      dots.innerHTML = html;
    }

    if (options.showDots) {
      dots.addEventListener("click", function (event) {
        var dot = event.target.closest("[data-page]");
        if (dot) scrollToPage(Number(dot.getAttribute("data-page")));
      });
    }

    // Keyboard: the viewport is a focusable region, so arrow keys move between pages
    // without the shopper having to tab through every card first.
    viewport.setAttribute("tabindex", "0");
    viewport.setAttribute("role", "region");
    viewport.setAttribute("aria-roledescription", "carousel");
    viewport.setAttribute("aria-label", "Customer video reviews");
    viewport.addEventListener("keydown", function (event) {
      recalcPages();
      // Home and End jump to the first and last page. Only from the viewport itself: a focused
      // video uses Home/End to seek, and that must keep working.
      if ((event.key === "Home" || event.key === "End") && event.target === viewport) {
        event.preventDefault();
        scrollToPage(event.key === "Home" ? 0 : pageCount - 1);
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      var next = currentIndex() + (event.key === "ArrowRight" ? 1 : -1);
      scrollToPage(Math.max(0, Math.min(pageCount - 1, next)));
    });

    // Touch swipe is the browser's own overflow scrolling (scroll-snap in CSS) rather than a
    // hand-rolled drag handler — it is smoother, interruptible, and gets momentum for free.
    var scrollTimer = null;
    viewport.addEventListener(
      "scroll",
      function () {
        if (scrollTimer) window.clearTimeout(scrollTimer);
        scrollTimer = window.setTimeout(renderDots, 80);
      },
      { passive: true },
    );

    window.addEventListener("resize", function () {
      recalcPages();
      renderDots();
    });

    renderDots();
  }

  // ------------------------------------------------------------------ init

  function render(root, payload) {
    var track = root.querySelector("[data-imagyn-vcarousel-track]");
    var viewport = root.querySelector("[data-imagyn-vcarousel-viewport]");
    var header = root.querySelector("[data-imagyn-vcarousel-header]");

    var reviews = (payload && payload.reviews) || [];

    // `locked` (no Pro entitlement) and "no video reviews yet" are both non-errors, and both
    // resolve to the merchant's configured empty behaviour. A shopper must never see a
    // half-rendered widget or an upgrade prompt on a live storefront.
    if (reviews.length === 0) {
      if (root.getAttribute("data-empty-behavior") === "message" && !payload.locked) {
        var message = root.getAttribute("data-empty-message") || "";
        root.innerHTML = '<p class="imagyn-vcarousel__empty">' + escapeHtml(message) + "</p>";
      } else {
        root.setAttribute("hidden", "");
      }
      return;
    }

    // The app's saved settings (payload.customization.videoCarousel) are the base; a value the
    // merchant changed in the Theme Editor wins (the block emits only those). Layout — cards
    // per row, spacing, corner radius, shape, width — stays in the Theme Editor.
    var saved = (payload.customization && payload.customization.videoCarousel) || {};
    var setting = window.ImagynShared.resolveSetting;
    var options = {
      showRating: setting(root, "data-show-rating", saved.showRating, true),
      showName: setting(root, "data-show-name", saved.showName, true),
      showVerified: setting(root, "data-show-verified", saved.showVerified, true),
      showText: setting(root, "data-show-text", saved.showText, true),
      textLength: setting(root, "data-text-length", saved.textLength, 120),
      showProduct: setting(root, "data-show-product", saved.showProduct, true),
      showProductImage: setting(root, "data-show-product-image", saved.showProductImage, true),
      showArrows: setting(root, "data-show-arrows", saved.showArrows, true),
      showDots: setting(root, "data-show-dots", saved.showDots, true),
    };
    // The stylesheet reads these two off the root.
    root.setAttribute("data-color-scheme", setting(root, "data-color-scheme", saved.colorScheme, "inherit"));
    root.setAttribute("data-play-button-style", setting(root, "data-play-button-style", saved.playButtonStyle, "solid"));

    var heading = root.getAttribute("data-heading");
    var subheading = root.getAttribute("data-subheading");
    if (heading || subheading) {
      var headerHtml = "";
      if (heading) headerHtml += '<h2 class="imagyn-vcarousel__heading">' + escapeHtml(heading) + "</h2>";
      if (subheading) headerHtml += '<p class="imagyn-vcarousel__subheading">' + escapeHtml(subheading) + "</p>";
      header.innerHTML = headerHtml;
      header.hidden = false;
    }

    track.innerHTML = reviews
      .map(function (review, index) {
        return renderCard(review, options, index);
      })
      .join("");

    var viewer = null;
    root.querySelectorAll("[data-imagyn-expand]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!viewer) viewer = createViewer(root, reviews, options);
        viewer.open(Number(button.getAttribute("data-index")), button);
      });
    });

    root.querySelectorAll("[data-imagyn-play]").forEach(function (button) {
      button.addEventListener("click", function () {
        var media = button.closest(".imagyn-vcarousel__media");
        var video = media && media.querySelector("[data-imagyn-video]");
        if (video) attachAndPlay(root, video);
      });
    });

    root.querySelectorAll("[data-imagyn-video]").forEach(function (video) {
      video.addEventListener("play", function () {
        pauseAll(root, video);
        var media = video.closest(".imagyn-vcarousel__media");
        if (media) media.setAttribute("data-playing", "true");
      });
      video.addEventListener("pause", function () {
        var media = video.closest(".imagyn-vcarousel__media");
        if (media) media.removeAttribute("data-playing");
      });
      video.addEventListener("error", function () {
        var media = video.closest(".imagyn-vcarousel__media");
        if (!media) return;
        media.removeAttribute("data-playing");
        var error = media.querySelector("[data-imagyn-media-error]");
        if (error) error.hidden = false;
      });
    });

    // A video that has scrolled out of view keeps playing audio otherwise — the single most
    // common complaint about video carousels.
    if ("IntersectionObserver" in window) {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting && !entry.target.paused) {
              entry.target.pause();
            }
          });
        },
        { threshold: 0.4 },
      );
      root.querySelectorAll("[data-imagyn-video]").forEach(function (video) {
        observer.observe(video);
      });
    }

    setupCarousel(root, viewport, track, options);
  }

  function init(scope) {
    (scope || document)
      .querySelectorAll("[data-imagyn-video-carousel]:not([data-imagyn-video-carousel-initialized])")
      .forEach(function (root) {
        root.setAttribute("data-imagyn-video-carousel-initialized", "true");

        var limit = Number(root.getAttribute("data-video-count")) || 12;

        fetch(PROXY_PATH + "?limit=" + encodeURIComponent(limit), { headers: { Accept: "application/json" } })
          .then(function (response) {
            if (!response.ok) throw new Error("Request failed");
            return response.json();
          })
          .then(function (payload) {
            if (!payload || !payload.ok) {
              root.setAttribute("hidden", "");
              return;
            }
            if (payload.appearance && window.ImagynAppearance) {
              window.ImagynAppearance.apply(payload.appearance);
            }
            render(root, payload);
          })
          .catch(function () {
            // Never leave a half-built widget on a live storefront.
            root.setAttribute("hidden", "");
          });
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      init(document);
    });
  } else {
    init(document);
  }

  // Theme Editor re-renders a section without a full page load.
  document.addEventListener("shopify:section:load", function (event) {
    init(event.target);
  });
})();
