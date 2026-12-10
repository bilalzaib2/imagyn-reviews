# Widget parity review and implementation spec

**Date:** 2026-12-10 · **Status:** implemented and released 2026-12-10 (app version 110) — see THEME_EXTENSION_RELEASE.md · **Live app version:** `imagyn-reviews-109`

Reviewed: the ten storefront widgets on the live storefront of `imagyn-netaccess-test`
(Dawn-family theme, 1280 and 390px, seeded local data), the extension source
(`extensions/imagyn-review-widgets`), the admin Widgets screen, and reviews.imagyn.co
(`/Users/bilalzaib/Code/imagyn-website`).

Not reviewed: Video Reviews Carousel with a real video (it hid itself, no video reviews exist);
any theme other than the test store's; Brand Studio themes other than the default.

## What on the website is artwork and what is a real widget

| Website element | What it is | Source |
|---|---|---|
| The ten gallery cards (tilted cards, avatar "M", "Loved by customers", "Customers say" chips, the seal above a footer) | Decorative SVG artwork. Not interface designs. | `app/components/widgets/artwork/*`, copied to the website by `scripts/sync-from-app.mjs` |
| Playground and per-widget "sample store" demos | Real storefront CSS with invented data, hand-written markup | `imagyn-website/src/widget-demo/widgets.tsx`, `widgets-extra.tsx` |
| Trust page details panel (pillar rows with descriptions) | Website-only layout. The real panel is plainer. | `imagyn-website/src/app/trust/page.tsx` |

Only two demo elements are not produced by the storefront scripts: the Product Reviews top bar
(stars, rating, count, green "Verified" tag) and the Trust Badge count wording "(467 verified)".

"Verified Store" does not exist anywhere on the website or in the app. The only store-level
claim is the Certified mark inside the Trust Badge. It needs a definition from the owner before
anything is built (item D1).

## Priority 0 — claims that do not match the product

### P0-1 Product Reviews top bar shows an unbacked "Verified" tag
- Website demo `RatingSummary` renders `imagyn-summary__quickbar-stars/-rating/-count` and
  `<span class="imagyn-tag imagyn-tag--success">Verified</span>`. `reviews-widget.js`
  `renderSummary` renders only the Write a review button in that bar.
- Nothing defines what that tag verifies. Recommended: remove it from the demo and make the demo
  markup match `renderSummary`. Do not add the tag to the storefront.
- Files: `imagyn-website/src/widget-demo/widgets.tsx` (`RatingSummary`).
- Accept: every class in `src/widget-demo/*.tsx` is emitted by an extension script
  (the class-diff check returns only modifier classes built by concatenation).

### P0-2 Admin and website artwork show the seal; a newly added Trust Badge is a pill
- `TrustBadgeArtwork` draws the seal. `trust_badge.liquid` `design` defaults to `pill`.
- The schema default cannot change: blocks that never saved `design` would switch on live stores.
- Recommended: keep the default; in the admin card and the website Trust Badge page state
  "Choose Verified reviews seal under Design", and add the pill to the artwork or the copy.
- Files: `app/components/widgets/widgetCatalog.shared.ts`, `WidgetsScreen.tsx`,
  `imagyn-website/src/lib/widgetSettings.ts` (add Design and Seal color; it still lists only
  outline/filled).
- Accept: `widgetSettings.ts` Trust Badge entry lists Design, Seal color; admin card names both designs.

### P0-3 Trust details panel is thinner than the website's
- Website: each pillar has a check icon, a one-line criterion and "Met". Storefront
  (`trust-badge.js` `renderPillarRow`): title and a status pill only. `api.reviews.trust.tsx`
  sends `key, title, status, statusLabel`, no description.
- Files: `app/routes/api.reviews.trust.tsx` (add `description` from
  `trustCertification.presentation.ts`), `trust-badge.js`, `imagyn-component-trust-badge.css`.
- Accept: each pillar row shows its criterion text; a not-met pillar is distinguishable without
  colour; panel has no horizontal scroll at 390px; axe clean.

## Priority 1 — visible storefront defects

### P1-1 Product Reviews: boxed panel, mixed alignment, numeric histogram labels
Observed on the product page:
- The widget paints `--imagyn-color-surface` (white) on an off-white theme with no inner
  padding, so content sits flush against the panel edge (`reviews-widget.css:12`).
- Four alignments in one block: Write a review top-left alone, "100% recommend" centred,
  "5.0 1 review" left, AI summary centred.
- Histogram rows are labelled 5/4/3/2/1; Store Reviews, Floating Reviews and the website demo
  use star labels. `reviews-widget.js:222` has its own `renderHistogram` instead of
  `ImagynShared.renderHistogram(..., { starLabels: true })`.
- Files: `reviews-widget.js`, `reviews-widget.css`, `imagyn-component-summary.css`.
- Accept: default surface is transparent, or the panel has ≥16px padding; summary uses one
  alignment axis; histogram comes from the shared renderer with star labels; no change for a
  store that set a background colour in the Theme Editor.

### P1-2 Duplicate AI summary and duplicate Write a review on one product page
- With Rating Badge + Product AI Summary + Product Reviews placed (the advertised set), the
  summary renders twice and Write a review appears twice within one screen.
- Files: `reviews-widget.js` (skip the inline summary when
  `[data-imagyn-ai-summary-block]` is on the page), `star_rating.liquid` (existing
  `show_ai_summary` stays the manual control).
- Accept: one AI summary per product page when both blocks exist; unchanged when only one exists.

### P1-3 Collection Rating Badge is centred under left-aligned cards
- `collection-rating-badges.css` hard-codes `justify-content: center` (tuned for one centred
  theme). On the test theme the title and price are left-aligned and the badge floats mid-card.
- Files: `collection-rating-badges.js` (copy the price element's computed `text-align`),
  `collection-rating-badges.css`, optional `alignment` setting (auto/left/center) in
  `collection_rating_badges.liquid`.
- Accept: badge left edge equals the price left edge on a left-aligned theme; still centred on
  a centred theme.

### P1-4 Review Carousel card composition
- A text-only card leaves about 100px blank above the title and its rows do not line up with
  media cards. Name, Verified Buyer and date are forced onto one centred line and crowd at
  three cards per row.
- Files: `imagyn-component-carousel.css`, `review-carousel.js`.
- Accept: text-only and media cards share the same baseline for stars and reviewer row; the
  reviewer row wraps to two lines before any text touches; verified at 1280, 768, 390.

### P1-5 Three different "verified" treatments, one unlabelled
- Check disc + "Verified Buyer": Product Reviews, Review Carousel.
- IMAGYN emblem + "Verified": Floating Reviews (`floating-reviews.js:49`).
- Plain text "Verified Buyer": Video Carousel (`video-reviews-carousel.js:104`).
- IMAGYN emblem alone after "Based on 3 store reviews": Store Reviews (`store-reviews.js:89`).
  An icon with no label implies a verification that is not stated.
- Files: add `ImagynShared.renderVerifiedBuyer()` in `imagyn-appearance.js`; use it in the four
  scripts; move the shared rules out of `imagyn-component-review-card.css`.
- Accept: one icon, one label ("Verified Buyer") everywhere a review is shown; Store Reviews
  emblem removed or labelled; badge still appears only when `verifiedPurchase` is true.

### P1-6 Store Reviews says "store reviews"
- `store-reviews.js:88` renders "Based on 3 store reviews"; the website and the product
  description say these are product reviews rolled up. Empty state has the same wording.
- Accept: "Based on N reviews"; empty state reworded; website demo already matches.

### P1-7 Phone: floating tab covers page content; small targets
- At 390px the pill sits fixed bottom-right over the footer's last line (the policy link).
- Write a review pill is about 24px tall (`imagyn-component-summary.css:97`, 0.3em padding at
  13px); carousel arrows are 36px (`imagyn-component-carousel.css:607`).
- Files: `imagyn-component-floating-reviews.css`, `floating-reviews.js` (hide or lift the tab
  when the page is scrolled to the bottom), `imagyn-component-summary.css`,
  `imagyn-component-carousel.css`.
- Accept: no page link is covered at the end of scroll; every control has a 44px touch target
  on coarse pointers and ≥24px everywhere; no layout shift on desktop.

## Priority 2 — consistency, customization, admin

### P2-1 Section headings disagree and ignore the theme's heading font
- Product Reviews 34px regular; Review Carousel and Store Reviews 20px semibold; Video Carousel
  1.4rem semibold. None use the theme heading family.
- Files: `imagyn-tokens.css` (one `--imagyn-heading-*` set, family falling back to
  `var(--font-heading-family)`), the four component stylesheets.
- Accept: the four headings compute to the same size, weight and family on the test theme.

### P2-2 Saved settings the storefront never reads
- `widget.shared.ts` presets carry `showAvatar`, `showCountry`, `showDate`,
  `showReviewerName`; `reviews-widget.js` reads none of them (only `showVerifiedBadge`).
- Decide per field: render it, or delete it from the presets and any control.
- Accept: every key in `WidgetSettings` is either read by `reviews-widget.js` or removed, with a test.

### P2-3 Two colour systems on Product Reviews, precedence invisible
- `star_rating.liquid` has four colours, radius and two font sizes that override Brand Studio
  through `resolveSettings` (theme wins). The app does not say so; the Trust Badge note says
  colours come from Brand Studio. Review Carousel emits a setting only when it differs from its
  default; Product Reviews emits all of them always.
- Files: `star_rating.liquid`, `reviews-widget.js`, admin Product Reviews editor.
- Accept: Product Reviews emits appearance attributes only when set; the admin editor states
  which settings the Theme Editor can override, with a deep link.

### P2-4 Admin preview of Product Reviews is hand-written React
- `app/routes/app.widgets.tsx:307` draws its own card. It cannot show P1-1 or P1-2. Brand Studio
  and the carousel already preview with real storefront CSS (`appearance-preview.tsx`,
  `widget-preview.carousel.tsx`).
- Accept: the Product Reviews editor preview runs the real `reviews-widget.js` and stylesheets on
  fixture data; changing a setting changes the preview without a save.

### P2-5 Thin or missing controls
| Block | Settings today | Missing |
|---|---|---|
| Product AI Summary, Store AI Summary | 0 | heading on/off, alignment, max width |
| Collection Rating Badge | 2 colours | alignment (P1-3), size, show count |
| Rating Badge | 3 | size, alignment, hide Write a review |
| Trust Badge | 12, Theme Editor only | no in-app preview of pill vs seal |
On/off: only Floating Reviews and Trust Badge have an Enabled switch. The Theme Editor's own
hide control covers the rest, so this is low priority.
- Accept: each new setting is in the block schema, emitted only when changed from its default,
  listed in `imagyn-website/src/lib/widgetSettings.ts`, and covered by a source-contract test.

### P2-6 AI summary artwork promises more than the block shows
- Artwork shows theme chips and Loved / Could improve lists. The blocks render one paragraph and
  "Recommended for". `positives` and `negatives` are already stored and shown only in the Trust panel.
- Either render the two lists in `ai-review-summary.js` and `store-ai-summary.js` (setting,
  default off), or caption the artwork as illustrative.

### P2-7 Accessibility details
- Trust panel video has no controls (`trust-badge.js`, `<video muted playsinline>`); media URLs
  are inserted without `escapeHtml`.
- No `:focus-visible` rule in `imagyn-component-modal.css`, `-drawer.css`, `-filters.css`,
  `-input.css`, `-chip.css`: confirm each interactive element there shows a focus ring.
- Stars are text glyphs (★/☆); the Trust Badge outline style depends on `-webkit-text-stroke`.
- Accept: axe clean on product, home and collection pages at 1280 and 390 with every block
  placed; keyboard reaches and operates every control; Escape closes panel, drawer and lightbox
  and returns focus.

## Decisions needed from the owner
- **D1** What "Verified Store" is: a new certificate component, or the existing Certified mark.
- **D2** P0-1: remove the "Verified" tag from the website (recommended) or define and build it.
- **D3** P2-6: build the Loved / Could improve lists or caption the artwork.
- **D4** Whether Trust Badge settings should also be editable inside the app.

## Rules for the implementer
- Every change must leave an untouched live block rendering as it does today: new settings
  default to current behaviour and are emitted only when changed.
- Verify in `tools/storefront-harness`, then on `imagyn-netaccess-test` with a local database
  (`DATABASE_URL` exported from `.env`), then release as a new app version; rollback is the
  previous version.
- Website changes are in a separate repository (`imagyn-website`); re-run
  `scripts/sync-from-app.mjs` after any extension CSS change.
- Redesigned admin stays limited to `verveonline.myshopify.com`.
