# Release 2026-12-12 — app version `imagyn-reviews-119`

Extension only (no server change; Railway stays `def0abe7`). Rollback: release 118.

- Product Reviews header columns sized in em, not rem: on a theme with a 62.5% root font size
  (a live store) version 118 drew the rating breakdown at about a third of its intended width.

# Release 2026-12-12 — app version `imagyn-reviews-118`

App half first: Railway `def0abe7` (commit 374bc79; no migration). Rollback: release 117; Railway
`ce75778e`. Version 117 scripts were checked against the new server on a live store before this
release (they ignore the new settings and send their own sort).

- Product Reviews follows Widgets > Product Reviews: heading (unless changed in the theme editor,
  marked by the new data-theme-heading attribute), breakdown, recommendation, gallery (row or
  grid, size, shape, count before Show all), initials, title, card media, helpful votes, replies,
  compact spacing, filters, default sort (first request sends an empty sort).
- Header: score column (large average, stars, count, recommendation) beside a width-limited
  breakdown on blocks 640px and wider (container query); narrower blocks stack as before.
- Customer photos: medium tiles (96px) by default; "Customer photos and videos" when a video is
  present; count beside the label; photos whose file is gone are removed; a video without a
  poster is a plain tile with the play mark.
- Unchanged on purpose: the block's theme-editor colour, corner and text-size settings are still
  not applied (one live store set 10px text there).

# Release 2026-12-12 — app version `imagyn-reviews-117`

App half first: Railway `4152654c` (commit 6e2952c; no migration). Rollback: release 116; Railway
`ed39c497`. Version 116 scripts ignore the new `questions` field, so the server rollback and the
extension rollback are independent.

- Product Reviews: a Reviews / Questions tab pair, shown only on stores that turned storefront
  questions on in the app (off by default, so no live store changes on release). Questions tab
  lists published, answered questions with paging and an Ask a question form (spam trap, timing
  check, per-connection limit server-side). New assets: product-questions.js,
  imagyn-component-questions.css. The block's existing children are wrapped in a panel div;
  no settings were added or removed.
- Store Reviews block renamed "Reviews Summary" (display name only; handle store_reviews and
  every settings id unchanged). Default heading "Customer reviews", default button label
  "Shop and review"; values a merchant already set are kept.

# Release 2026-12-12 — app version `imagyn-reviews-116`

App half first: Railway `2480fcf5` (migration 20261212120000, additive). Rollback: release 115;
Railway `1760c8e7` (ignores the new columns); then optionally the migration's rollback.sql.

- Video Reviews Carousel: "Watch and read the full review" opens the video uncropped beside the
  full review, with previous/next, arrow keys, focus trap, Escape and focus restore.
- Trust Badge: an "at risk" store (certified, a requirement failing, inside its 7-day grace) keeps
  the seal and the panel says a requirement needs attention and until when.
- Product Reviews and Rating Badge follow the store's storefront-review policy: form and write
  buttons hidden when "off"; email required and explained under "confirmed buyers"; a note when
  confirmation emails are on; the success message says what happens next.

# Release 2026-12-12 — app version `imagyn-reviews-115`

"Sort by" no longer wraps beside its select on a 390px theme (seen on a live store after 114).
CSS only. Rollback: release 114.

# Release 2026-12-12 — app version `imagyn-reviews-114` (trust integrity and review display)

App half first (Railway, backward compatible with the 113 scripts), then the extension.
Rollback: `shopify app release --version imagyn-reviews-113 --allow-updates`; Railway: the previous
deployment. No migration; no merchant setting or review record is changed by either half.

- Imagyn Certified replaces "Verified Store" / "Trust Certification" everywhere. Shoppers see the
  certification section and seal only while the store is certified; the panel says the mark is the
  reviews software's own and not a Shopify, government or consumer-body certification.
- Trust Badge figures and histogram cover published Verified Buyer reviews only.
- Fixed: the Trust Badge's details panel threw on open (renderHistogram called without its
  receiver) and never rendered on any store.
- Rewarded reviews say "Received a reward for this review" on every review surface.
- Product Reviews pages on the server (every review reachable), sorts by recent, helpful, highest,
  lowest, and filters by star rating or media.
- Spam trap and minimum fill time on the storefront review form.
- Video carousel posters come only from the video itself.

# Release 2026-12-11 — app version `imagyn-reviews-113`

Helpful-vote buttons' accessible names include their visible count; Home/End in both carousels;
video carousel arrows work with dots off. Rollback: release 112.

# Release 2026-12-11 — app version `imagyn-reviews-112`

Video carousel cards are the containing block for their screen-reader text (no horizontal page
scroll on phones). Rollback: release 111.

# Release 2026-12-11 — Railway `242de6f0`, app version `imagyn-reviews-111`, website `3b35f3e`

Commit `e9f90a0`. Rollback: Railway `2176f5de`; `shopify app release --version imagyn-reviews-110 --allow-updates`.

- In-app settings for Store Reviews, Floating Reviews and the Video Reviews Carousel (same
  precedence as 110: blocks emit a value only when changed; app values otherwise; defaults equal
  the blocks'). Text and per-placement layout stay in the Theme Editor.
- Text-only carousel cards: a quiet decorative quotation mark fills the space beside photo cards.
- Both admin preview frames repeat their ready message until the editor answers.
- Fixed: DOMContentLoaded handed init the Event (store-reviews.js, floating-reviews.js).

Verified on `imagyn-netaccess-test` (live storefront, local database) with non-default saved
settings: all applied at 1280 and 390px; all widgets render; video plays from Shopify's CDN; no
CSP reports; axe clean; no [hidden] element displayed; preview frames follow drafts. After
release a live merchant storefront served the 111 assets with its own configuration unchanged.

Security review (Shopify app security check, CLI 5.2.3): 56 "unauthenticated endpoint" findings
are admin routes behind authenticateAdminDeduped (awaits authenticate.admin) and two token-checked
public pages; 51 innerHTML findings are the untracked prototype (30) and storefront sinks whose data
is escaped, browser-generated or enum-limited, plus email HTML that passes sanitizeEmailHtml. The
one script logging a token prefix now logs the length only. Dependency automation is not set up.

---

# Release 2026-12-10 — widget parity: Railway `2176f5de`, app version `imagyn-reviews-110`, website `e38cbe6`

Implements docs/WIDGET_PARITY_SPEC.md (P0–P2) with the owner's decisions. Commit `314dbda`,
merged with main as `03f93bf`.

| | Live | Rollback |
|---|---|---|
| Railway | `2176f5de` (`03f93bf`), no migrations | `046599fe` (`fc5e747`) |
| App version | `imagyn-reviews-110` | `shopify app release --version imagyn-reviews-109 --allow-updates` |
| reviews.imagyn.co | `e38cbe6` | promote `dpl_APu3wa2xX5MJFvfh3CbnGQK9jFVt` in Vercel |

Backward compatibility: new settings live on one store-wide widget row (`storefront-widgets`),
defaults reproduce the previous look, and blocks now emit a Theme Editor value only when it
differs from the block default (defaults equal the app's own), so an untouched block renders as
before and a deliberately changed one still wins. Two intended visible changes for everyone:
the carousel's store-wide "Verified" badge is gone (it was not a verified-only figure), and the
video carousel's "not available" panel no longer covers every card (bug).

Verified on `imagyn-netaccess-test` (live storefront, local database): all ten widgets at 1280
and 390px, including a video review submitted through the storefront form, uploaded to Shopify's
CDN and played in the Video Reviews Carousel; Theme Editor placement; the in-app editor and its
live preview; seal only when certified; no CSP reports; axe (serious/critical) clean; no
[hidden] element displayed. After release a live merchant storefront served the 110 assets with
no errors.

---

# App versions `imagyn-reviews-108` and `-109`, released 2026-12-10

- **108** (config only): `allowed_navigation_hosts = []` declared explicitly. Tested hypothesis:
  the Dev Dashboard's "Allowed sources required" banner stayed after 106/107 although the
  active version's form shows the Judge.me source. It stayed after 108 too, so the banner's
  condition is not visible to us; raise it with Shopify partner support.
- **109**: the seal's disc defaults to black (owner request). Seal remains opt-in.

Widget audit on `imagyn-netaccess-test` (live storefront, local DB, 1280 and 390px): Product
Reviews, Rating Badge, Product AI Summary, Collection Rating Badges, Review Carousel, Store
Reviews, Store AI Summary, Floating Reviews and Trust Badge (seal) all rendered real data; no
horizontal overflow, page errors or CSP reports. Video Reviews Carousel correctly hid itself
(no video reviews; its default empty state) — playback is not yet verified with a real video.

---

# App version `imagyn-reviews-107` — Trust Badge seal, released 2026-12-10

Commit `c9f7b45`. Only the Trust Badge changes (`trust-badge.js`, its stylesheet and
`trust_badge.liquid`). Rollback: release 106.

- **New, opt-in:** a Design setting (default "Compact pill", so placed blocks look the same)
  adds the "Verified reviews" seal, drawn from the Trust Badge showcase artwork. Its line reads
  "Certified by Imagyn" only while the store is certified and the indicator is on; otherwise
  "4.8 · 128 verified reviews". New Seal color setting for the disc.
- **Fixed, visible to merchants who changed these settings:** Badge style, Badge size and Star
  style never applied (set on the wrapper, styled on the button). Filled badges and the
  Certified chip rendered white on white whenever Brand Studio had no text colour, because
  `--imagyn-color-text` defaults to `currentColor`; they now use a resolved ink. The pill's
  count rose from 4.37:1 to AA contrast. The block now loads `imagyn-utilities.css`.

Verified: `tools/storefront-harness/trust.html` (certified and `?certified=0`, 1100 and 390px,
axe clean, dialog opens and returns focus); then on the real storefront of
`imagyn-netaccess-test` through `shopify app dev` with a local database — the seal rendered
"4.7 · 3 verified reviews" for a non-certified store, no CSP report. After release, a live
merchant storefront still loaded its Imagyn widgets with no console errors.

---

# App version `imagyn-reviews-106` — network access, released 2026-12-10

Configuration-only release: `shopify.app.toml` gains `[network_access]` (required since
2026-12-08 for apps with a theme app extension or app proxy; Shopify rejects deploys without
it). Extension code is byte-identical to 105. Rollback: release 105.

```toml
[network_access]
allowed_sources = ["https://s3.amazonaws.com/me.judge.review-images/"]
```

How the list was built:

- Every storefront script request goes to `/apps/reviews` on the store's own domain (app proxy),
  so `app.imagyn.co` is never contacted from the browser.
- A read-only production query of every URL in review media, appearance tokens, brand overrides
  and widget settings found three origins: `cdn.shopify.com` (Shopify, not listable),
  Judge.me's path-style S3 bucket (imported reviews, one store), and `picsum.photos` (seeded
  placeholder images on the Verve Online dev store only — not declared).
- No storefront link points at a host of ours, so `allowed_navigation_hosts` is not declared.

Tested on `imagyn-netaccess-test.myshopify.com`, a dev store created with the
`network_access_testing` feature preview (Verve Online cannot get the preview: it is chosen at
store creation). `shopify app dev` ran against a local database with disposable seeded reviews.
On the live storefront, with the `Content-Security-Policy-Report-Only` header present and
listing the Judge.me bucket: Review Carousel, Floating Reviews (tab and drawer) and Product
Reviews rendered; every Shopify CDN and Judge.me image loaded; no `securitypolicyviolation`
fired. Negative control: an image from undeclared `picsum.photos` fired `img-src` as expected.
The dev preview was cleaned afterwards.

---

# Theme extension release — `imagyn-reviews-105`, released 2026-11-27

`extensions/imagyn-review-widgets` changes reach storefronts only through
`shopify app deploy` followed by a release of that version. A Railway deploy does not ship
them.

| | |
|---|---|
| Released | `imagyn-reviews-105`, commit `806c8a3`, 2026-11-27 |
| Replaced | `imagyn-reviews-103` (2026-11-11, commit `7702fdd`) — the rollback target |
| Skipped | `imagyn-reviews-104` (`a32e71f`), created unreleased, superseded by 105 |
| App half | Railway deployment `364869da` (commit `a32e71f`) went out first, so the stylesheet's new variable was already being sent when 105 released |
| Config | `shopify.app.toml` unchanged since 103: no scope, webhook, URL or proxy change |

Verified after release in the Verve Online theme editor preview (the storefront itself is
password-protected): the carousel renders, the product row appears on a block never
customised in the Theme Editor, and dates and product names render at the readable muted
grey. Keyboard scrolling was verified against the same script in the storefront harness.

## What this release changes

All changes are in the Review Carousel block only. No other block, Liquid file or schema
setting changes.

### 1. The product row appears on carousel blocks nobody customised

`assets/review-carousel.js` (commit `4feb0b2`)

- `mergeCarouselSettings` mapped `showReviewerName` and `showMedia` from the app settings but
  never `showProductName`. `review_carousel.liquid` emits `data-show-product` only when it
  differs from the default, so on a block untouched in the Theme Editor `showProduct` was
  undefined and the product row never rendered. The dashboard's "Show product name" switch
  did nothing.
- `showProductImage` was read from nowhere. It is now mapped from the app settings, and
  `readSettings` defaults it to `true` so a storefront running against an older response
  keeps showing the thumbnail.

**What shoppers will see:** a product row (name, thumbnail, product rating) under each
carousel card on stores that never touched those Theme Editor settings. This is the
dashboard's default; a merchant who turned it off in the dashboard keeps it off.

### 2. A video review without a thumbnail no longer shows a broken image

`assets/review-carousel.js`, `assets/imagyn-component-carousel.css` (this pass)

- The card used `media.thumbnailUrl || media.url`. For a video with no thumbnail that put the
  video file in an `<img>`, which browsers draw as a broken image with its alt text.
- It now draws a dark tile with the play mark, labelled with the same alt text
  (`role="img"`). Photos and videos that have thumbnails are unchanged.
- Verified in a browser against the real script and stylesheet (`tools/storefront-harness`
  with the payload intercepted so one video has no thumbnail): one tile, no `<img>` pointing
  at a video, accessible name present.

The admin's carousel preview already behaves this way, so after release the preview and the
storefront match again.

### 3. Carousel dates and product names meet contrast

`assets/imagyn-component-carousel.css`, plus `app/services/carouselSettings.shared.ts`

- The dashboard's muted colour (`#6b6b6b` by default, 5.3:1 on white) was dimmed a second
  time by the shared 0.6 opacity, rendering `#a6a6a6` (2.4:1, under WCAG AA).
- The app now sends `--imagyn-carousel-muted-opacity: 1` with the colour, and the carousel's
  date and product-name rule reads it. A response without carousel settings has neither
  variable and keeps the previous look.
- The app half ships with the Railway deploy and is harmless on its own (no stylesheet
  reads the variable until this release).

### 4. The carousel can be scrolled from the keyboard

`assets/review-carousel.js`, `assets/imagyn-component-carousel.css`

- The track is the element that scrolls and the cards hold nothing focusable, so with the
  arrow buttons turned off a keyboard user could not reach later reviews
  (`scrollable-region-focusable`).
- With more than one review, the track gets `tabindex="0"` and an accessible name
  ("<heading>, scrollable"); Left/Right move exactly one card (the arrow buttons' step);
  a visible inset focus ring. Autoplay already pauses on focus.

**Verified** against the real script and stylesheet in `tools/storefront-harness`, at 1100
and 390px: axe reports no violations; the date renders `rgb(107,107,107)` at opacity 1;
each arrow press moves one card (310px at 390, 329px at 1100) and Left moves back.

## Before releasing

- [ ] `npx vitest run app/services/carouselStorefront.test.ts` passes
- [ ] `git diff <last released extension commit> -- extensions/` shows only the files above
- [ ] `node --import tsx tools/storefront-harness/build-payload.ts`, then open
      `tools/storefront-harness/index.html` from a static server at the repo root and check
      the carousel at desktop and 390px

## Release steps (as run)

1. `shopify app deploy --no-release --version <tag> --message "<what and commit>"` — creates
   the version without giving it to any merchant. Read the build output: it must show no
   Liquid errors.
2. `shopify app release --version <tag> --allow-updates` — never `--allow-deletes` unless an
   extension is meant to go.
3. On Verve Online's storefront, check a product page with the Review Carousel block:
   - product row present on each card
   - any video review without a thumbnail shows the dark tile, not a broken image

`shopify app deploy` also pushes `shopify.app.toml`. Diff it against the released
configuration first; nothing in this pass changes it.

### 5. A Liquid comment moved out of the carousel's opening tag

`blocks/review_carousel.liquid` (`806c8a3`). Every deploy reported `LiquidHTMLSyntaxError:
Expected HtmlTagClose but got EndOfInput` because a `{%- comment -%}` sat inside the `<div>`'s
attribute list. The block rendered correctly (the warning is in 103 too). Rendering is
unchanged; the deploy log is now clean.

## Known, not caused by this release

- The carousel's product row shows name and rating but no thumbnail on Verve Online, in
  both the admin preview and the storefront: those products have no `featuredImage` stored.

## Rollback

`shopify app release --version imagyn-reviews-103 --allow-updates`, or release 103 from the
Partner Dashboard. Theme app extension assets are
versioned with the app, so the earlier `review-carousel.js` returns with it. No data or
setting is migrated by this release, so rolling back loses nothing.
