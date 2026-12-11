(function () {
  // Storefront Questions & Answers: a Questions tab beside Reviews in the Product Reviews block
  // (blocks/star_rating.liquid).
  //
  // Nothing happens until reviews-widget.js reports, through "imagyn:questions-config", that
  // the merchant has storefront questions switched on (Reviews > Questions in the app). Until
  // then the tab list stays hidden and the block looks exactly as it did.
  //
  // Data: GET /apps/reviews/questions (published, answered questions only) and POST to the same
  // path (held until the merchant answers). Both are app/routes/api.reviews.questions.tsx. The
  // asker's email is never sent back to the storefront.
  //
  // ES5 only, like every script in this extension: themes still serve these to old browsers.
  var PROXY_PATH = "/apps/reviews/questions";
  var PAGE_SIZE = 10;
  var NAME_MAX = 120;
  var BODY_MIN = 3;
  var BODY_MAX = 2000;
  var EMAIL_PATTERN = /^[^\s<>,;"@]+@[^\s<>,;"@]+\.[^\s<>,;"@]+$/;

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function escapeHtml(value) {
    var div = document.createElement("div");
    div.textContent = value === null || value === undefined ? "" : String(value);
    return div.innerHTML;
  }

  function formatDate(value) {
    try {
      return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    } catch (error) {
      return "";
    }
  }

  // ------------------------------------------------------------------------------ tabs

  function tabsOf(root) {
    return Array.prototype.slice.call(root.querySelectorAll("[data-imagyn-qa-tab]"));
  }

  function panelFor(root, name) {
    return root.querySelector('[data-imagyn-qa-panel="' + name + '"]');
  }

  function selectTab(root, name, moveFocus) {
    tabsOf(root).forEach(function (tab) {
      var selected = tab.getAttribute("data-imagyn-qa-tab") === name;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.setAttribute("tabindex", selected ? "0" : "-1");
      var panel = panelFor(root, tab.getAttribute("data-imagyn-qa-tab"));
      if (panel) {
        if (selected) panel.removeAttribute("hidden");
        else panel.setAttribute("hidden", "");
      }
      if (selected && moveFocus) tab.focus();
    });
    if (name === "questions" && root.__imagynQa && !root.__imagynQa.loaded) {
      loadPage(root.__imagynQa, 0);
    }
  }

  function tabLabel(text, count) {
    return escapeHtml(text) + (count > 0 ? ' <span class="imagyn-qa-tabs__count">' + count + "</span>" : "");
  }

  // Automatic activation, as the WAI-ARIA tabs pattern recommends when showing a panel is
  // instant: arrow keys, Home and End move between tabs and show their panel.
  function onTabKeyDown(root, event) {
    var tabs = tabsOf(root);
    var index = tabs.indexOf(event.currentTarget);
    var next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next === -1) return;
    event.preventDefault();
    selectTab(root, tabs[next].getAttribute("data-imagyn-qa-tab"), true);
  }

  // ------------------------------------------------------------------------------ list

  function renderItem(question, storeName, index) {
    return (
      '<li class="imagyn-qa__item">' +
      '<div class="imagyn-qa__row">' +
      '<span class="imagyn-qa__mark" aria-hidden="true">Q</span>' +
      '<div class="imagyn-qa__content">' +
      '<p class="imagyn-qa__text" tabindex="-1" data-imagyn-qa-index="' + index + '">' +
      '<span class="imagyn-visually-hidden">Question: </span>' + escapeHtml(question.body) + "</p>" +
      '<p class="imagyn-qa__meta">' + escapeHtml(question.askerName) + " · " + escapeHtml(formatDate(question.createdAt)) + "</p>" +
      "</div></div>" +
      '<div class="imagyn-qa__row imagyn-qa__row--answer">' +
      '<span class="imagyn-qa__mark imagyn-qa__mark--answer" aria-hidden="true">A</span>' +
      '<div class="imagyn-qa__content">' +
      '<p class="imagyn-qa__text"><span class="imagyn-visually-hidden">Answer from ' + escapeHtml(storeName) + ": </span>" +
      escapeHtml(question.answer) + "</p>" +
      '<p class="imagyn-qa__meta">' + escapeHtml(storeName) + " · " + escapeHtml(formatDate(question.answeredAt)) + "</p>" +
      "</div></div>" +
      "</li>"
    );
  }

  function loadPage(state, offset) {
    var els = state.els;
    state.loaded = true;
    els.more.setAttribute("hidden", "");
    els.error.setAttribute("hidden", "");
    if (offset === 0) {
      els.loading.removeAttribute("hidden");
      els.list.setAttribute("aria-busy", "true");
    } else {
      els.more.disabled = true;
    }

    fetch(PROXY_PATH + "?productId=" + encodeURIComponent(state.productId) + "&offset=" + offset + "&limit=" + PAGE_SIZE, {
      headers: { Accept: "application/json" },
    })
      .then(function (response) {
        if (!response.ok) throw new Error("Request failed");
        return response.json();
      })
      .then(function (data) {
        if (!data || !data.ok) throw new Error("Request failed");
        state.storeName = data.storeName || state.storeName;
        var questions = data.questions || [];
        var html = "";
        for (var i = 0; i < questions.length; i++) html += renderItem(questions[i], state.storeName, offset + i);
        if (offset === 0) els.list.innerHTML = html;
        else els.list.insertAdjacentHTML("beforeend", html);
        state.count = offset + questions.length;
        state.total = typeof data.total === "number" ? data.total : state.count;

        els.loading.setAttribute("hidden", "");
        els.list.removeAttribute("aria-busy");
        if (state.count === 0) els.empty.removeAttribute("hidden");
        else els.empty.setAttribute("hidden", "");
        if (data.hasMore) els.more.removeAttribute("hidden");
        els.more.disabled = false;

        // After "Show more", move to the first new question so keyboard and screen-reader users
        // continue from where the list grew rather than from the button.
        if (offset > 0) {
          var first = els.list.querySelector('[data-imagyn-qa-index="' + offset + '"]');
          if (first) first.focus();
        }
      })
      .catch(function () {
        els.loading.setAttribute("hidden", "");
        els.list.removeAttribute("aria-busy");
        els.more.disabled = false;
        if (offset === 0) state.loaded = false;
        els.error.removeAttribute("hidden");
      });
  }

  // ------------------------------------------------------------------------------ form

  function setFieldError(input, errorEl, message) {
    if (message) {
      errorEl.textContent = message;
      errorEl.removeAttribute("hidden");
      input.setAttribute("aria-invalid", "true");
    } else {
      errorEl.textContent = "";
      errorEl.setAttribute("hidden", "");
      input.removeAttribute("aria-invalid");
    }
  }

  function validate(els) {
    var name = els.name.value.trim();
    var email = els.email.value.trim();
    var body = els.body.value.trim();
    var nameError = !name ? "Please enter your name." : name.length > NAME_MAX ? "Your name is too long." : "";
    var emailError = email && !EMAIL_PATTERN.test(email) ? "Please enter a valid email address, or leave it empty." : "";
    var bodyError =
      body.length < BODY_MIN ? "Please write your question." : body.length > BODY_MAX ? "Your question is too long." : "";
    setFieldError(els.name, els.nameError, nameError);
    setFieldError(els.email, els.emailError, emailError);
    setFieldError(els.body, els.bodyError, bodyError);
    if (nameError) return els.name;
    if (emailError) return els.email;
    if (bodyError) return els.body;
    return null;
  }

  function openForm(state) {
    var els = state.els;
    els.form.removeAttribute("hidden");
    els.ask.setAttribute("aria-expanded", "true");
    els.status.setAttribute("hidden", "");
    state.formOpenedAt = Date.now();
    els.name.focus();
  }

  function closeForm(state, focusAsk) {
    var els = state.els;
    els.form.setAttribute("hidden", "");
    els.ask.setAttribute("aria-expanded", "false");
    if (focusAsk) els.ask.focus();
  }

  function submitQuestion(state, event) {
    event.preventDefault();
    var els = state.els;
    els.formError.setAttribute("hidden", "");
    var invalid = validate(els);
    if (invalid) {
      invalid.focus();
      return;
    }

    var formData = new FormData();
    formData.append("productId", state.productId);
    formData.append("askerName", els.name.value.trim());
    formData.append("askerEmail", els.email.value.trim());
    formData.append("body", els.body.value.trim());
    formData.append("website", els.trap.value);
    formData.append("elapsedMs", String(Date.now() - state.formOpenedAt));

    els.submit.disabled = true;
    els.submit.textContent = "Sending…";

    fetch(PROXY_PATH, { method: "POST", body: formData, headers: { Accept: "application/json" } })
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return null;
          })
          .then(function (data) {
            if (!response.ok || !data || !data.ok) {
              throw new Error((data && data.error) || "Your question could not be sent. Please try again.");
            }
            return data;
          });
      })
      .then(function (data) {
        var name = els.name.value.trim();
        els.form.reset();
        closeForm(state, false);
        els.status.textContent =
          "Thanks, " + name + ". Your question was sent to the store and appears here once it's answered." +
          (data.notifyByEmail ? " We'll email you when it is." : "");
        els.status.removeAttribute("hidden");
        els.status.focus();
      })
      .catch(function (error) {
        els.formError.textContent = error.message;
        els.formError.removeAttribute("hidden");
        els.formError.focus();
      })
      .then(function () {
        els.submit.disabled = false;
        els.submit.textContent = "Send question";
      });
  }

  // ------------------------------------------------------------------------------ panel

  function renderPanel(panel, uid) {
    var id = function (name) {
      return "imagyn-qa-" + name + "-" + uid;
    };
    panel.innerHTML =
      '<div class="imagyn-qa">' +
      '<div class="imagyn-qa__header">' +
      '<p class="imagyn-qa__intro">Ask about this product. The store answers, and answered questions are shown here.</p>' +
      '<button type="button" class="imagyn-reviews__submit imagyn-qa__ask" aria-expanded="false" aria-controls="' + id("form") + '" data-imagyn-qa-ask>Ask a question</button>' +
      "</div>" +
      '<p class="imagyn-qa__status" role="status" tabindex="-1" data-imagyn-qa-status hidden></p>' +
      '<form class="imagyn-reviews__form imagyn-qa__form" id="' + id("form") + '" aria-label="Ask a question" novalidate data-imagyn-qa-form hidden>' +
      '<div class="imagyn-reviews__field">' +
      '<label for="' + id("name") + '">Name</label>' +
      '<input type="text" id="' + id("name") + '" autocomplete="name" maxlength="' + NAME_MAX + '" required aria-describedby="' + id("name-hint") + " " + id("name-error") + '" data-imagyn-qa-name>' +
      '<p class="imagyn-reviews__photo-hint" id="' + id("name-hint") + '">Shown with your question.</p>' +
      '<p class="imagyn-qa__field-error" id="' + id("name-error") + '" data-imagyn-qa-name-error hidden></p>' +
      "</div>" +
      '<div class="imagyn-reviews__field">' +
      '<label for="' + id("email") + '">Email (optional)</label>' +
      '<input type="email" id="' + id("email") + '" autocomplete="email" aria-describedby="' + id("email-hint") + " " + id("email-error") + '" data-imagyn-qa-email>' +
      '<p class="imagyn-reviews__photo-hint" id="' + id("email-hint") + '">Only used to tell you when your question is answered. Never shown.</p>' +
      '<p class="imagyn-qa__field-error" id="' + id("email-error") + '" data-imagyn-qa-email-error hidden></p>' +
      "</div>" +
      '<div class="imagyn-reviews__field">' +
      '<label for="' + id("body") + '">Your question</label>' +
      '<textarea id="' + id("body") + '" rows="4" maxlength="' + BODY_MAX + '" required aria-describedby="' + id("body-error") + '" data-imagyn-qa-body></textarea>' +
      '<p class="imagyn-qa__field-error" id="' + id("body-error") + '" data-imagyn-qa-body-error hidden></p>' +
      "</div>" +
      '<p class="imagyn-reviews__form-error" role="alert" tabindex="-1" data-imagyn-qa-form-error hidden></p>' +
      '<div class="imagyn-visually-hidden" aria-hidden="true">' +
      '<label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off" data-imagyn-qa-trap></label>' +
      "</div>" +
      '<div class="imagyn-qa__actions">' +
      '<button type="submit" class="imagyn-reviews__submit" data-imagyn-qa-submit>Send question</button>' +
      '<button type="button" class="imagyn-qa__cancel" data-imagyn-qa-cancel>Cancel</button>' +
      "</div>" +
      "</form>" +
      '<p class="imagyn-reviews__loading" data-imagyn-qa-loading hidden>Loading questions…</p>' +
      '<ul class="imagyn-qa__list" aria-label="Answered questions" data-imagyn-qa-list></ul>' +
      '<p class="imagyn-reviews__empty imagyn-qa__empty" data-imagyn-qa-empty hidden>No answered questions yet. Be the first to ask.</p>' +
      '<p class="imagyn-reviews__error" data-imagyn-qa-error hidden>Questions couldn\'t be loaded. ' +
      '<button type="button" class="imagyn-qa__retry" data-imagyn-qa-retry>Try again</button></p>' +
      '<button type="button" class="imagyn-qa__more" data-imagyn-qa-more hidden>Show more questions</button>' +
      "</div>";

    var q = function (selector) {
      return panel.querySelector(selector);
    };
    return {
      ask: q("[data-imagyn-qa-ask]"),
      status: q("[data-imagyn-qa-status]"),
      form: q("[data-imagyn-qa-form]"),
      name: q("[data-imagyn-qa-name]"),
      nameError: q("[data-imagyn-qa-name-error]"),
      email: q("[data-imagyn-qa-email]"),
      emailError: q("[data-imagyn-qa-email-error]"),
      body: q("[data-imagyn-qa-body]"),
      bodyError: q("[data-imagyn-qa-body-error]"),
      formError: q("[data-imagyn-qa-form-error]"),
      trap: q("[data-imagyn-qa-trap]"),
      submit: q("[data-imagyn-qa-submit]"),
      cancel: q("[data-imagyn-qa-cancel]"),
      loading: q("[data-imagyn-qa-loading]"),
      list: q("[data-imagyn-qa-list]"),
      empty: q("[data-imagyn-qa-empty]"),
      error: q("[data-imagyn-qa-error]"),
      retry: q("[data-imagyn-qa-retry]"),
      more: q("[data-imagyn-qa-more]"),
    };
  }

  function setup(root, detail) {
    var tablist = root.querySelector("[data-imagyn-qa-tabs]");
    var reviewsPanel = panelFor(root, "reviews");
    var questionsPanel = panelFor(root, "questions");
    var productId = root.getAttribute("data-product-id");
    if (!tablist || !reviewsPanel || !questionsPanel || !productId) return;

    root.setAttribute("data-imagyn-qa-ready", "");
    var tabs = tabsOf(root);
    tabs.forEach(function (tab) {
      var panel = panelFor(root, tab.getAttribute("data-imagyn-qa-tab"));
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      panel.setAttribute("tabindex", "0");
      tab.addEventListener("click", function () {
        selectTab(root, tab.getAttribute("data-imagyn-qa-tab"), false);
      });
      tab.addEventListener("keydown", function (event) {
        onTabKeyDown(root, event);
      });
    });

    var uid = (questionsPanel.id || "imagyn-qa-panel").replace(/[^a-zA-Z0-9_-]/g, "");
    var state = {
      productId: productId,
      storeName: "the store",
      loaded: false,
      count: 0,
      total: 0,
      formOpenedAt: Date.now(),
      els: renderPanel(questionsPanel, uid),
    };
    root.__imagynQa = state;

    var els = state.els;
    els.ask.addEventListener("click", function () {
      if (els.form.hasAttribute("hidden")) openForm(state);
      else closeForm(state, true);
    });
    els.cancel.addEventListener("click", function () {
      closeForm(state, true);
    });
    els.form.addEventListener("submit", function (event) {
      submitQuestion(state, event);
    });
    els.form.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeForm(state, true);
    });
    els.more.addEventListener("click", function () {
      loadPage(state, state.count);
    });
    els.retry.addEventListener("click", function () {
      loadPage(state, 0);
    });

    updateCounts(root, detail);
    tablist.removeAttribute("hidden");

    // A link to "#questions" (for example from a rating badge or an email) opens this tab.
    if (window.location.hash === "#questions") {
      selectTab(root, "questions", false);
      root.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
  }

  function updateCounts(root, detail) {
    var reviewsTab = root.querySelector('[data-imagyn-qa-tab="reviews"]');
    var questionsTab = root.querySelector('[data-imagyn-qa-tab="questions"]');
    if (reviewsTab) reviewsTab.innerHTML = tabLabel("Reviews", detail.totalReviews || 0);
    if (questionsTab) questionsTab.innerHTML = tabLabel("Questions", (detail.questions && detail.questions.total) || 0);
  }

  document.addEventListener("imagyn:questions-config", function (event) {
    var detail = event.detail || {};
    var root = detail.root;
    if (!root || !detail.questions || !detail.questions.enabled) return;
    if (root.hasAttribute("data-imagyn-qa-ready")) {
      updateCounts(root, detail);
      return;
    }
    setup(root, detail);
  });

  // "Write a review" (in the summary or a Rating Badge) opens the review form, which lives in
  // the Reviews panel: show that panel first so the form is not opened, and scrolled to, out of
  // sight. Listened for on window in the capture phase so this runs before reviews-widget.js's
  // own listener on document, whatever order the scripts loaded in.
  window.addEventListener(
    "imagyn:write-review-toggle",
    function () {
      Array.prototype.forEach.call(document.querySelectorAll("[data-imagyn-qa-ready]"), function (root) {
        selectTab(root, "reviews", false);
      });
    },
    true
  );
})();
