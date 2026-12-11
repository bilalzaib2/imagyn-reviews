# Imagyn Reviews vs Judge.me — product parity and UX blueprint

**Date:** 2026-12-12 · **Imagyn state audited:** `main` at `29a3985`, Railway `4ea273c5`, app version `imagyn-reviews-113`
**Status:** research and specification only. No code, settings, merchant data or deployments were changed to produce it.

This document supersedes the parity sections of `JUDGEME_PARITY_AUDIT.md`, `JUDGEME_GAP_MATRIX.md` and
`JUDGEME_COMPETITIVE_RESEARCH.md` (their first-hand UI notes from 2026-11-07 remain valid and are reused
here). `WIDGET_PARITY_SPEC.md` was implemented in versions 110–113; what it left open is carried into §10.

---

## 0. Evidence and how to read this document

| Source | What it established | Confidence |
|---|---|---|
| Judge.me help centre (`judge.me/help`), fetched 2026-12-12 | Features, plan gating, limits, trust rules | High. Pages are summarised by a fetch tool, so re-read a page before quoting it verbatim |
| Shopify App Store listing (`apps.shopify.com/judgeme`) | Plans and prices: Free, and Awesome at $15/month with a 15-day trial | High |
| Judge.me installed on `verveonline` (development store, Free plan), viewed in the admin 2026-12-12 | Widget gallery, Review Widget editor, Trust Badge editor, Medals editor, Widget settings, Publishing and moderation | High for layout and controls. The store has 0 Judge.me reviews, so populated tables and bulk actions were not seen |
| Imagyn source at `29a3985` | What Imagyn implements | High. Admin screens were read from loaders, actions and components rather than each rendered state |
| Imagyn admin on Verve and the production widget preview (this session) | Real behaviour of admin pages and all ten widgets at 320–1280px | High for what was exercised |
| Live merchant storefront (Grace Store, view only) | Six widgets on a real theme, version 113 | High. No live store uses the Video Carousel, Trust Badge or Collection badges on the pages checked |

**Not inspected, so not claimed:** `judge.me/pricing`, `judge.me/medals`, `judge.me/authenticity` and
`judge.me/trust-badge-for-buyers` (all refused automated access); Judge.me's rendered public store pages;
any Judge.me tooltip on the Verified badge; how Judge.me hosts and transcodes video; Judge.me's populated
Reviews table.

**Status vocabulary (parity matrix):** COMPLETE (works, seen working) · PARTIAL (works, materially narrower)
· MISSING · BROKEN (exists and misbehaves or misleads) · NOT VERIFIED (built, never exercised end to end
by anyone in this audit).

**Priorities:** P0 broken, misleading or unsafe · P1 essential functional parity · P2 merchant customization
and UX · P3 premium design · P4 differentiators. **Size:** S under a day · M one to three days · L about a
week · XL more than a week. **[DB]** needs a schema migration (explicit approval every time, per
`CLAUDE.md`). **[EXT]** needs a theme-extension release. **[SCOPE]** needs a new Shopify scope or webhook
approval, which forces merchants to re-consent.

---

## 1. Executive assessment

Imagyn Reviews is a credible second-tier competitor today, not yet a Judge.me replacement. The storefront
is in better shape than the trust layer underneath it.

**Genuinely competitive now**

- **Storefront rendering.** All ten widgets render cleanly from 320 to 1280px with no horizontal scroll,
  no script errors and no serious accessibility violations, on both the preview and a live merchant theme.
- **Unified brand system.** One brand (Brand Studio) with per-surface overrides feeds every widget and
  email. Judge.me has one primary colour, then two unrelated editing models (see §6.1).
- **In-app settings for nine of ten widgets**, with previews that run the real storefront scripts. Judge.me's
  newer carousels, grid, snippets and AI summary can only be configured in the Shopify theme editor.
- **Email Studio on the Free plan**, with presets, live preview and real delivery proof. Judge.me charges
  for email styling beyond a logo.
- **Import with provenance and undo**, verified against real Judge.me exports.
- **AI summaries (product and store) and AI reply drafts**, level with Judge.me's paid tier.
- **Price.** Pro is $9.99 against $15, with unlimited reviews and requests on Free.

**Noticeably behind**

- **Verification integrity.** A merchant can tick "Verified purchase" on any review, and reviews from
  CSV-created requests are marked verified with no order behind them. Judge.me verifies only from order
  data and never lets a merchant set the badge. This is the most serious gap (§4, P0).
- **Review collection depth.** One trigger (fulfilment), one global delay, no refund or cancellation
  handling, no email-confirmed web reviews, no store reviews, no custom questions.
- **Review display depth.** The product widget offers two sort orders, no filters or search, and cannot
  show more than 50 reviews per product.
- **Integrations and syndication.** One Shopify Flow trigger. No Klaviyo, Shop app, Google Shopping
  submission or social push.
- **Q&A.** An admin screen exists with no way for a shopper to ask a question or see an answer.

**The trust system specifically.** Imagyn already has the right architecture: four computed pillars, no
manual override of certification, COD treated as legitimate. Judge.me shipped an almost identical
"Trust Certification" (95% of verified reviews published, five verified reviews, three months trading).
What Imagyn lacks is integrity at the inputs and honesty at the edges: the verified flag is editable, the
badge's numbers include unpublished reviews while its text says they do not, certification is only
recomputed when the merchant opens the app, and incentivised reviews are not disclosed to shoppers.

**Recommendation.** Do not widen rollout beyond current merchants until the P0 list in §11 is done. It is
about two weeks of work, mostly small, and it turns the trust layer from a liability into the product's
strongest differentiator.

---

## 2. Feature parity matrix

Judge.me plan: **F** Free, **A** Awesome ($15/month). Imagyn plan: **F** Free, **P** Pro ($9.99/month).

### 2.1 Review collection

| Feature | Judge.me (verified) | Imagyn today | Status | Gap and action |
|---|---|---|---|---|
| Automatic requests | F. Triggers: created, paid, fulfilled, archived; delivered is A. Wait 0–365 days, send time and weekday | F. Fulfilment only; delay in days; opt-in per store (`autoRequestEnabled` defaults off) | PARTIAL | Add delivered trigger with fulfilment fallback (P1, [SCOPE] if a new webhook topic is needed). Four other triggers show as "Coming soon" in the dropdown: remove them until built |
| Order-type schedules | Domestic, international, POS each with own timing (early access for custom reminder timing) | One global delay | PARTIAL | P2 [DB]. Not a rollout blocker |
| Per-product timing | A | None | MISSING | P4 [DB] |
| One email per order with several products | F, 1–7 products, prioritisation is A | One request per line item | PARTIAL | P2: combine line items of one order into one email |
| Reminders | A. Up to 3, skipped if the first was unopened | P. Two (`reminder_1`, `reminder_final`), counted from first send | PARTIAL | Acceptable. Add "skip if unopened" only if open tracking proves reliable |
| Refund, cancellation, return handling | Full refund skips the request; refunded items excluded; active returns excluded | None. Only `fulfillments/create` is subscribed; a refunded order still gets a request | BROKEN | P1 [SCOPE]: subscribe `refunds/create` and `orders/cancelled`; cancel scheduled requests. Until then, check order financial status at send time (P0-lite, S) |
| Manual requests | F. Single, CSV batch, segments | F. Order picker, customer, segment presets, CSV | COMPLETE | CSV requests must not yield verified reviews (§4) |
| Past orders | F. One-time, up to 5,000 | F. Bulk order picker | COMPLETE | — |
| Review link and QR | F. Product, all products, store | Token links only | PARTIAL | P2: shareable product link and QR. Reviews from them are unverified unless email-matched |
| SMS, WhatsApp, push | Integration-only (no native channel) | None | N/A | Add a "review request ready" Flow trigger instead (P2) |
| In-email star rating | Stars or button; full in-email form is A | F. One-tap stars | COMPLETE | — |
| Review form | Popup or hosted; multi-step or compact; body 5,000, title 100; 5 images (10 MB), 1 video (100 MB) or YouTube link | Inline form and hosted page; 10 photos (5 MB), 1 video (100 MB, 60 s); title max 120 on the hosted page only; no server length caps | PARTIAL | P1: server-side length caps on both paths (S). Multi-step form is P3 |
| Who may write web reviews | Everyone, signed-in customers, or no one | Everyone, always | PARTIAL | P1: per-store setting (everyone / verified buyers only via email match / off) |
| Email-confirmed web reviews | Confirmation email, verified only when the email matches an order for that product | None. Web reviews are always unverified | MISSING | P1 [DB]. Core of §4 |
| Store reviews | Separate type; requested after or before product review | No store-review type (`Review.productId` is required). "Store Reviews" widget is a roll-up of product reviews | MISSING | P2 [DB] |
| Custom questions | A. Ten templates, five answer types | None | MISSING | P4 [DB] |
| Low-rating "contact us" step | F | None | MISSING | P3. Must never block submission |
| Spam protection | Spam filter is A (web and API reviews) | Per-IP throttle (5 per 15 min), link, profanity and banned-word holds. No CAPTCHA or honeypot | PARTIAL | P0: honeypot field and minimum fill time (S). No third-party CAPTCHA needed |
| Unsubscribe and suppression | Blocklist | HMAC unsubscribe, per-store suppression, bounce and complaint handling | COMPLETE | P1: add the `List-Unsubscribe` header (S) |
| Attribution and customer matching | Order-linked | Order id lives on `ReviewRequest`, not on `Review` | PARTIAL | P0 [DB]: store verification evidence on the review (§4.1) |

### 2.2 Review management

| Feature | Judge.me (verified) | Imagyn today | Status | Gap and action |
|---|---|---|---|---|
| Reviews workspace | Tabs with counts, eight filters, search, sort | Tabs with counts (All, Pending, Approved, Rejected, Archive); filters for status, rating, product, date, verified; search; detail panel; keyboard navigation | COMPLETE | Add source and media filters (P2, S) |
| Auto-publish | On by default; rules by rating, verification, media, sentiment; pending reviews auto-publish after 14 days | Off by default (everything lands Pending); rules by minimum rating and verified; holds for links, profanity, banned words | PARTIAL | P1: decide the default for new stores and add the 14-day auto-publish of untouched Pending reviews, or the Transparency pillar punishes merchants for not moderating (§4.3) |
| Hide with a required reason | Fixed list | Fixed list (`hiddenReason`), single and bulk | COMPLETE | — |
| Editing reviews | Title and media free; body capped at 30 characters of difference; rating, name and date locked; reviewer emailed with a revert link | Merchant can change rating, body, reviewer name and the verified flag, with no audit trail and no notice | BROKEN | P0: lock rating, name and verified; cap body edits; record an edit log (§4.1) |
| Creating reviews by hand | Not offered for verified reviews | "New review" form with a "Verified purchase" checkbox | BROKEN | P0: keep the form (merchants do transcribe offline reviews) but mark such reviews "Added by the store", never verified |
| Deleting | Merchants delete only imported reviews; customers delete their own | Merchant soft-deletes anything | PARTIAL | P1: deleted verified reviews keep counting against Transparency (§4.3) |
| Replies | Public and private; AI drafts A (3 tones, 500/day) | Public; AI drafts P with tones | COMPLETE | Private (email-only) reply is P3 |
| Featured and pinned | Featured feeds carousels; up to 5 pinned per product | Featured flag drives carousel order | PARTIAL | Pin-to-top in the product widget is P2 (S) |
| Bulk moderation | Publish, hide | Approve, reject with reason, archive, restore, delete | COMPLETE | Ahead |
| Q&A | A. Tab in the review widget, moderation, "ask community" emails | Admin screen only. `createQuestion` and `getPublicQuestions` have no callers | BROKEN | P0: hide the Questions tab until the storefront half exists. P2 [EXT]: build it |
| Product groups | A | F | COMPLETE | Ahead on plan |
| Media management | Hide or download a video per review | Delete media per item | COMPLETE | — |
| Sentiment and topics | F (AI) | None | MISSING | P4 |
| Import | Judge.me CSV, wizard, Amazon, Etsy, AliExpress, CJ; 17 migration guides. Imports are unverified except order-linked Loox, Yotpo, Stamped | CSV, Judge.me (verified against real exports), Loox, Stamped, Ali Reviews (built from documented formats). Dry run and per-batch undo. Imports never verified | COMPLETE | Ahead on undo. P4: verify imports by order match (§4.1) |
| Export | CSV, 100,000 rows | CSV, 10,000 rows, rate-limited, audit-logged | PARTIAL | Raise the cap with streaming (P2, S) |
| Archived reviews off the storefront | — | Video carousel query omits `archivedAt` (`getVideoReviews`, `review.server.ts:430`) | BROKEN | P0 (S): use `LIVE_REVIEW` |

### 2.3 Marketing and growth

| Feature | Judge.me (verified) | Imagyn today | Status | Gap and action |
|---|---|---|---|---|
| Coupons for reviews | A. Tiers by text, photo, video; no rating condition; reminder for unused coupons | F. Rewards on approval (verified, photo, video conditions; no rating condition); separate manual coupon campaigns | PARTIAL | Tiers are P2 [DB] |
| Disclosure of incentivised reviews | "Review earned a reward" badge, automatic | None on the storefront | BROKEN | P0 [EXT]: label every rewarded review to shoppers (§4.4) |
| Referrals | A, with widget | Admin-created codes, manual conversion check, no customer-facing surface | PARTIAL | P4. Consider hiding until complete |
| Google Shopping | A. API feed through a managed Merchant Center account. XML feeds stop working 2027-01-15 | Token-gated XML and JSON feeds, nothing submitted | PARTIAL | P1: confirm what replaces XML before January 2027, or the feed is dead on arrival |
| Rich snippets | JSON-LD aggregate F; per-review A | JSON-LD written to a product metafield, rendered by the Product Reviews block | PARTIAL | BROKEN edge: the metafield is only re-synced from admin actions, so auto-approved reviews leave stale ratings. P1 (S): sync on every publish |
| AI shopping visibility | Server-rendered reviews, expanded JSON-LD | JSON-LD (10 reviews); reviews render client-side | PARTIAL | P4 |
| Public reviews page | Happy Customers widget (A) and the Judge.me Reviews site | `reviews-site.$slug`, opt-in, hidden for development stores | COMPLETE | No certification content on it yet (§4.3) |
| Social proof widgets | Pop-up (A), counters, medals | Floating tab, Trust Badge | PARTIAL | Pop-up is P4 |
| Integrations | 130+ claimed; Klaviyo, Flow (2 triggers, 2 actions), loyalty apps | One Flow trigger (review created) | PARTIAL | P2: Flow "request ready" trigger and "review published" payload; Klaviyo events P4 |
| Shop app, Meta, TikTok sync | F / A | None | MISSING | P4. Shop sync requires order-linked reviews, which §4.1 provides |
| Analytics | Collection rate, sources, verified share, revenue attribution, benchmark | Totals, trend, completion rate, conversion insights, AI digest | PARTIAL | P2: collection rate as the headline; verified share. Revenue attribution P4 |
| AI summaries | A. Product insights, store summary, keywords with sentiment | P. Product and store summary, positives, negatives, recommendation | COMPLETE | — |

### 2.4 Merchant experience

| Area | Judge.me (verified) | Imagyn today | Status | Gap and action |
|---|---|---|---|---|
| Navigation | Reviews, Analytics, Settings, Resources; Reviews has three tabs | Legacy: Dashboard, Reviews, Analytics, Settings. Redesign (Verve only): Home, Reviews, Requests, Widgets, Analytics, Settings | PARTIAL | Two admins in production. Finish the redesign rollout (§7) |
| Dashboard | Setup guide, five metrics incl. trust scores, status row | Setup guide, needs-attention row, metrics, trust card | COMPLETE | Setup step "widget configured" passes when a settings row exists, not when a block is on the theme |
| Settings architecture | Searchable two-pane, 21 sections | Grouped index with status lines (redesign) | COMPLETE | — |
| Widget gallery | Illustrated cards, per-theme selector, app-embed warning, Install disabled until it can work, "Your live widgets" tab | Illustrated cards with original artwork, install detection, Customize and Add to theme | PARTIAL | Detection reports "Can't check" on seven cards for a password-protected store, and cannot detect three widgets at all (§6.5) |
| Branding | One colour, rating icon (A), verified checkmark toggle (A) | Brand Studio (P): tokens, themes, per-surface overrides | COMPLETE | Free stores get no brand control at all: give Free one accent colour (§6.2) |
| Email Studio | Templates list, sender, styling (mostly A) | Four template types, five presets, logo, test send, sender identity | COMPLETE | Multiple request templates P4 [DB] |
| Billing and permissions | Persistent plan pill | Managed Pricing; billing page lists two Pro features as "Coming soon" | PARTIAL | P0 (S): remove unbuilt items from a paid plan's list |
| Onboarding | Asks about imports and past orders; six auto-checked steps | Five derived steps | PARTIAL | P2: add "request reviews from past orders" and real install detection |
| Installation guidance | Install button per widget, Liquid snippets for manual placement | Deep link into the theme editor through App Bridge (fixed this week) | COMPLETE | Liquid snippet fallback is P3 |
| Empty, loading, error states | Present | Present on redesigned screens; skeletons on storefront | COMPLETE | — |

---

## 3. Widget-by-widget audit and specification

**Shared rules for every widget**

- **Install:** Widgets → Add to theme opens the theme editor with the block pre-added (app block) or the
  embed switched on (app embed). **Remove:** delete the block or switch the embed off in the theme editor.
  Uninstalling the app removes everything; no theme code is ever edited.
- **Colours and type** come from the brand tokens (§6.2). Widgets inherit the theme's fonts by default.
- **Data honesty:** a widget renders nothing rather than placeholder content when it has no real data,
  unless the merchant chose a visible empty state.
- **Accessibility floor:** WCAG 2.2 AA, 44px touch targets on coarse pointers, visible focus, full keyboard
  operation, no motion under `prefers-reduced-motion`, no horizontal page scroll from 320px.
- **Preview:** the admin preview is the real storefront script and stylesheet on fixture or real data in an
  iframe, updated on every change without saving.

### 3.1 Product Reviews

| | |
|---|---|
| Judge.me equivalent | Review Widget (F; themes and most styling A). Styled in the Judge.me admin with a full live preview on sample or real data |
| Placement | Product template, below the product information. One per product page |
| Type | App block `star_rating`. Needs a product |
| Free / Pro | Free. Grid and carousel layouts are Pro |
| Current state | COMPLETE for rendering. PARTIAL for display options |

**Design.** One left-aligned column: section heading, rating summary (average, count, star histogram),
optional AI summary, media gallery, sort and filter bar, review list, pagination. Each review: stars,
title, body, media thumbnails, reviewer name with the Verified Buyer mark, date, store reply, helpful vote.

**App settings (appearance and behaviour):** layout (list; grid and carousel on Pro), reviews per page,
default sort, show verified mark, show reviewer name and date, show helpful votes, show media gallery,
show write-a-review button, show AI summary. **Theme editor settings (placement):** section heading text,
max width, show structured data. Existing colour, radius and size settings in the block stay as optional
per-placement overrides (§6.3).

**Gaps**

| # | Gap | Priority |
|---|---|---|
| PR-1 | At most 50 reviews are ever returned per product (`api.reviews.tsx:151`); "load more" pages inside those 50. Add real server pagination | P1 M |
| PR-2 | Sort is recent or helpful only. Add highest and lowest rating, and "with photos and videos" | P1 S |
| PR-3 | No rating filter, no search. Judge.me has both (search is A). Add a histogram-click rating filter first; search later | P2 M |
| PR-4 | The bar is labelled "Filters & Sorting" over a single select. Rename until filters exist | P0 S [EXT] |
| PR-5 | Web reviews cannot become verified (§4.1) | P1 |
| PR-6 | No pinned review | P2 S |
| PR-7 | No Q&A tab (§2.2) | P2 L |

### 3.2 Product Rating Badge

| | |
|---|---|
| Judge.me equivalent | Star Rating Badge (F; 1-versus-5-star style and CSS are A) |
| Placement | Product template, directly under the product title, above the price |
| Type | App block `rating_badge`. Needs a product |
| Free / Pro | Free |
| Current state | COMPLETE |

**Design.** One line: five stars, average to one decimal, review count as a link that scrolls to the
reviews. **App settings:** size, alignment, show count, show write-a-review link. **Theme editor:** empty
state (hide, or "No reviews yet"), star and text colour overrides.
**Gaps:** none blocking. A single-star compact variant ("★ 4.8 (128)") is P3.

### 3.3 Collection Rating Badge

| | |
|---|---|
| Judge.me equivalent | Star Rating Badge on collection pages (F), added per theme |
| Placement | Every product card in collection, search and featured-collection grids |
| Type | App embed `collection_rating_badges`, switched on once |
| Free / Pro | Free |
| Current state | NOT VERIFIED on a live merchant theme in this audit; COMPLETE in preview |

**Design.** Stars and count under the card title, matching the card's own text alignment. No badge for
products with no reviews. **App settings:** size, alignment (auto, left, centre), show count.
**Gaps:** card detection relies on Dawn's `.card-wrapper` with a product-link fallback. Add a theme
compatibility check (§6.5) and a "card selector" advanced field for themes it misses (P2 S).

### 3.4 Review Carousel

| | |
|---|---|
| Judge.me equivalent | Cards Carousel and Testimonials Carousel (F), configured only in the theme editor; Classic carousel curated in the app |
| Placement | Homepage, below the hero or featured collection. Also valid on product pages and landing pages |
| Type | App block `review_carousel` |
| Free / Pro | Free |
| Current state | COMPLETE. Keyboard: arrow keys, Home, End (version 113) |

**Design.** A row of cards on a scroll-snap track; featured reviews first, then reviews with media.
Card: media (optional), stars, title, body excerpt, reviewer with Verified Buyer mark, product row.
**App settings:** about 60 (cards per breakpoint, image position, fit and ratio, card style, typography,
arrows, dots, autoplay, loop). **Theme editor:** heading, review count, show summary.
**Gaps:** no review-source selector. Judge.me lets each block choose all, product, current product,
current collection, featured only, or tagged reviews. Add "current product" and "featured only" (P2 M).

### 3.5 Video Reviews Carousel

Specified in full in §8. Judge.me equivalent: Videos Carousel (F), theme-editor only. Imagyn: Pro.

### 3.6 Store Reviews

| | |
|---|---|
| Judge.me equivalent | All Reviews Counter (F) for the summary; Happy Customers widget (A) for the full page |
| Placement | Homepage social-proof section, or a dedicated Reviews page |
| Type | App block `store_reviews` |
| Free / Pro | Free |
| Current state | PARTIAL. It is a store-wide roll-up of product reviews, not store reviews |

**Design.** Large average, star row, "Based on N reviews", distribution bars, optional store AI summary,
one call to action. **Gaps**

| # | Gap | Priority |
|---|---|---|
| SR-1 | The name promises store reviews; the data is product reviews and the button ("Write a Review") links to the all-products collection. Rename the widget "Reviews Summary" in the admin and theme editor, and label the button "Shop and review" or remove it | P0 S [EXT] |
| SR-2 | No review list. Add an optional list of recent reviews with product links, so it can serve as an all-reviews page | P2 M |
| SR-3 | True store reviews (service, delivery) need a store-review type | P2 L [DB] |

### 3.7 Floating Reviews

| | |
|---|---|
| Judge.me equivalent | Floating Reviews Tab (A) |
| Placement | Every page, fixed to the left or right edge. Opens a drawer |
| Type | App embed `floating_reviews` |
| Free / Pro | Free (Judge.me charges for it) |
| Current state | COMPLETE on a live theme |

**Design.** A small edge tab with rating; the drawer shows the summary, distribution and ten recent
reviews, scoped to the product on product pages. **App settings:** position, label, what to show.
**Gaps:** offer to hide the tab on product pages where the full widget is present (P2 S); add a
"hide on mobile" switch (P2 S).

### 3.8 Product AI Summary

| | |
|---|---|
| Judge.me equivalent | AI product review insights inside the Review Widget (A): summary, keywords with sentiment, highlight. Needs 5 text reviews, refreshes every 30 days |
| Placement | Product template, above the reviews or near the description |
| Type | App block `ai_review_summary`. Needs a product |
| Free / Pro | Pro to generate. A downgraded store keeps showing its last summary |
| Current state | COMPLETE |

**Design.** A quiet panel: one short paragraph, optional "Loved" and "Could improve" lists, and the line
"Summarised by AI from N reviews". **App settings:** heading on or off, alignment, show insights.
**Gaps:** state the minimum review count and the date generated (P1 S); decide whether a downgraded store
should keep displaying a summary that no longer updates (owner decision; recommended: keep it, but show
its date).

### 3.9 Store AI Summary

Same as 3.8 at store scale. Judge.me equivalent: AI Reviews Summary widget (A), theme-editor only.
Placement: homepage or About page. **Gap:** the admin card tells merchants to generate it under
"Settings > Growth > AI Review Intelligence", a path that does not match the redesigned settings groups
(`widgetCatalog.shared.ts:134`). Fix the copy and link straight to the control (P0 S).

### 3.10 Trust Badge

Specified in §4 and §5. Judge.me equivalents: Trust Badge (F) with the CERTIFIED mark, Medals (F),
Verified Reviews Counter (F, needs more than 20 verified reviews). Current state: BROKEN on accuracy of
its numbers and explainer text (§4.5); rendering is COMPLETE.

---

## 4. Trust and certification architecture

Three separate claims, each with its own evidence, label and placement. They must never be merged.

| Claim | Scope | What it asserts | Who decides |
|---|---|---|---|
| **Verified Buyer** | One review | This reviewer bought this product from this store | The system, from order data |
| **Verified reviews** | A count and a rating | These figures cover only published Verified Buyer reviews | Arithmetic over the above |
| **Imagyn Certified** | The store | The store currently meets four published criteria | The system, rechecked on a schedule |

### 4.1 Verified Buyer

**Rule.** A review is Verified Buyer only when it is linked to a Shopify order that contains the reviewed
product (or a product in the same product group). No person can set it: not the merchant, not Imagyn staff.

**Evidence stored on the review [DB].** Today the only field is the boolean `verifiedPurchase`, and the
order id lives on `ReviewRequest`. Add to `Review`:

| Field | Purpose |
|---|---|
| `verificationSource` enum | `request_order`, `email_order_match`, `customer_account`, `import_order_match`, `none` |
| `verifiedOrderId`, `verifiedLineItemId` | The order evidence. Unique per store on `(verifiedOrderId, verifiedLineItemId)` so one purchase verifies one review |
| `verifiedAt` | When the check ran |
| `origin` enum | `request`, `storefront`, `merchant_added`, `import` — what the shopper-facing "how collected" note is built from |

`verifiedPurchase` stays as the derived boolean every existing query reads (`verificationSource != none`),
so storefront endpoints and the trust calculator need no change. The migration is additive; backfill
existing `verifiedPurchase = true` reviews from their `ReviewRequest` where an order id exists.

**Paths**

| Path | Today | Specified |
|---|---|---|
| Request link (`r.$token`) from an order-based request | Verified | Verified, `request_order`, order ids copied from the request |
| Request link from a **CSV-created** request (no order) | **Verified** (`r.$token.tsx:159`, unconditional) | Not verified. Origin `request`. Optionally upgraded by email match below |
| Storefront form | Never verified | After submission, send a confirmation email. When the link is clicked and the email matches an order containing that product, mark `email_order_match`. Otherwise it stays unverified |
| Admin "New review" | **Merchant checkbox** (`ReviewForm.tsx:107`) | Checkbox removed. Origin `merchant_added`, never verified |
| Admin edit | **Merchant can toggle verified, rating, name, body** | Verified, rating, reviewer name and date are read-only. Body edits limited to small corrections and recorded in an edit log; the review shows "Edited by the store" if the body changed |
| Import | Never verified; source's own claim kept in `sourceVerified` | Unchanged. P4: `import_order_match` when the row's email and product match a Shopify order |

**Order matching for web reviews.** Query the customer's orders by email for a line item of the product or
its group. Shopify gives apps 60 days of orders by default; older orders need `read_all_orders`
([SCOPE], Shopify approval). Until that scope is granted, a match only succeeds for recent orders and the
product must say so in the merchant-facing help text.

**COD.** A COD order is a real order. It qualifies once it is fulfilled. If the parcel is refused and the
order is cancelled or fully refunded before the review is written, the request is cancelled (§2.1). A
review already written keeps its mark: the purchase happened, and removing the mark after a refund would
let merchants strip verification from unhappy customers by refunding them.

**Display.** One mark everywhere a single review is shown: the check disc and the words "Verified Buyer"
(already unified in version 110). Merchants may hide the mark store-wide (it is a display preference) but
cannot show it on an unverified review. Selecting the mark opens a short note:

> **Verified Buyer.** Imagyn Reviews matched this review to an order for this product from this store.
> The store cannot add or remove this mark.

Unverified reviews carry no negative label. Optional per-review origin notes, off by default, mirror what
Judge.me calls transparency badges: "Imported from another reviews app", "Added by the store".

### 4.2 Verified reviews (the aggregate)

**Meaning.** "4.8 from 59 verified reviews" means: the average rating and count of **published** Verified
Buyer reviews. It says nothing about the store itself.

**Calculation.** Count and average over reviews where `verifiedPurchase` is true, status is approved, and
the review is neither archived nor deleted. Today `refreshTrustCertification` selects every verified
review regardless of status (`trustCertification.server.ts:529`), so the badge on Verve reads "59 verified
reviews, 4.0" while only 76% of them are published. That contradicts the badge's own explainer and is a
P0 fix.

**Where it may appear.** The Trust Badge pill, the Verified Reviews seal, the trust details panel. Not on
individual reviews and not as a replacement for the all-reviews rating in the Product Reviews summary,
unless that summary is explicitly labelled.

**Preventing unsupported claims**

- The label always says "verified reviews", never "verified store" or "verified".
- Minimum of 5 published verified reviews before any seal renders; below that, the widget renders nothing.
- Where a verified-only rating sits near an all-reviews rating, each is labelled. The trust panel's
  histogram currently mixes all approved reviews with a verified-only headline: label it "All reviews" or
  restrict it to verified (P0 S).
- The figures are computed server-side and are not editable anywhere.

### 4.3 Imagyn Certified (store certification)

**Name.** Use **"Imagyn Certified"**. Retire "Verified Store", which appears on the seal design, the admin
artwork and the marketing site. Imagyn does not verify a store's identity, ownership or legal standing,
and "Verified Store" says it does. Rename the fourth pillar from "Verified Store History" to
"Established store" for the same reason.

**Criteria.** All four must hold. Thresholds are fixed and public.

| Pillar | Requirement | Evidence | Change from today |
|---|---|---|---|
| Transparent review practices | At least 5 verified reviews, and at least 95% of **decided** verified reviews are published | Imagyn's own review records | Today every Pending review counts as unpublished, so a merchant who has not moderated yet fails (Verve: 76.3%). Count a Pending review only once it is 14 days old, and auto-publish untouched Pending verified reviews at 14 days unless a hold rule matched. Hidden, rejected, archived and merchant-deleted verified reviews all count against the store, whatever reason was recorded |
| Real completed orders | A recent real order completed through a live payment method. COD qualifies | Last 50 orders' gateway names | Rename from "Payment & Checkout Availability". Do not describe it as buyer protection. Judge.me requires a provider with a dispute path and excludes COD-only stores; Imagyn deliberately does not, because its merchants are COD-heavy, so the wording must claim only what is checked |
| Clear shipping and refund policies | Both policies exist, have substance and state a timeframe | Shopify shop policies | Needs `read_legal_policies`. State "Needs permission" honestly until granted |
| Established store | Trading for at least 90 days | Shop creation date | Renamed only |

**COD stores qualify.** That is a deliberate difference from Judge.me and a selling point in Imagyn's
markets.

**Granting, rechecking, revoking**

| Event | Today | Specified |
|---|---|---|
| Recheck | Only when the merchant opens the dashboard and the snapshot is over 12 hours old, or on manual recheck. A store whose merchant never opens the app keeps its last status indefinitely | Scheduled: the in-process scheduler rechecks every store with a visible badge once a day, using the offline token. P0 |
| A pillar starts failing | Seal removed at the next recalculation | 7-day grace period. The merchant is emailed on day 0 and day 5 with the failing pillar and the fix. The seal stays during grace and is removed on day 7 |
| Verified reviews drop below 5 | Pending | 30-day grace, then removed |
| Permission revoked or app uninstalled | — | Seal removed immediately |
| Recheck fails (API error) | — | Keep the last status for up to 72 hours, then show nothing rather than a stale seal |
| Merchant pauses display | Supported | Unchanged; pillars keep calculating |
| Manual grant or override | Impossible | Stays impossible. No staff override either |

Shoppers never see "pending", "at risk" or "not certified". They see the seal or nothing.

**Merchant dashboard.** Keep the current Trust & certification page structure (status, four rows, pause
switch). Add: the date of the next scheduled check, the grace countdown when a pillar fails, a history of
status changes, and for the Transparency pillar the exact list of verified reviews counted as unpublished
with one-click moderation.

**Customer-facing explanation.** The trust details panel and a public page per store:

> **Imagyn Certified.** This store uses Imagyn Reviews to collect its reviews. Imagyn Reviews checks four
> things automatically and removes this mark if any stops being true: the store publishes at least 95% of
> its verified reviews; real orders complete through its checkout; its shipping and refund policies state
> clear terms; and it has traded for at least 90 days. Last checked: 12 December 2026.
> Imagyn Reviews is the store's reviews software. This is not a government, Shopify or independent
> consumer-body certification.

The last sentence is required. A seal issued by the vendor the store pays must not be presented as an
independent certification (FTC 16 CFR 465.6 reasoning; UK DMCC "misleading" standard).

**Public verification page (P2).** `reviews.imagyn.co/s/<store>/certificate` (served by the existing
`reviews-site` routes): current status, the four criteria with pass dates, last-checked time. The seal
links to it. A seal that links to nothing cannot be checked by a shopper.

### 4.4 Review authenticity standards

| Standard | Today | Specified | Priority |
|---|---|---|---|
| Incentivised reviews are disclosed | Rewards are issued; nothing is shown to shoppers | Every review that earned a reward shows "Received a reward for this review" on all widgets. The reward record already links to the review | P0 M [EXT] |
| Rewards never depend on rating | Enforced and tested | Unchanged | — |
| Ratings cannot be edited | Editable | Locked (§4.1) | P0 |
| Negative reviews cannot be quietly suppressed | Hide needs a reason; no shopper-facing statement | Transparency pillar as specified, plus a "How reviews work" note (below) | P1 |
| Statement of how reviews are verified | None | A "How reviews are collected and verified" link in the Product Reviews footer and the trust panel, opening a short generated note: which reviews are verified and how, that the store can hide reviews with a recorded reason, the share of verified reviews published, and that rewards are labelled. Required in substance by EU Directive 2019/2161 (UCPD Art. 7(6)) and the UK DMCC Act | P1 M [EXT] |
| Spam and fake reviews | IP throttle and content holds | Add honeypot and minimum fill time; one review per customer email per product; flag bursts from one IP for review | P0 S / P1 M |

### 4.5 What must change before the current Trust Badge is honest

1. The verified flag cannot be set by hand, and CSV-request reviews are not verified (§4.1).
2. Count and average use published verified reviews only (§4.2).
3. The explainer text in `trust-badge.js` ("confirmed by Shopify order data", "this store cannot manually
   mark a review verified") becomes true once 1 is done. Until then it is false.
4. Certification is rechecked on a schedule (§4.3).
5. "Verified Store" is renamed (§4.3) on the seal, the admin artwork and the website.
6. The trust panel's histogram is labelled or restricted to verified reviews (§4.2).

---

## 5. Badge family, eligibility and placement

One original family, built from the Imagyn mark's eight-dot ring and a check. Flat, two-colour, no
gradients, no laurels, ribbons or medals (those are Judge.me's visual language).

### 5.1 The four badges

| Badge | Form | Text | Eligibility | Sizes |
|---|---|---|---|---|
| **Verified Buyer mark** | 14px check disc, inline with text | "Verified Buyer" | The single review is verified (§4.1) | One size, scales with text (1em) |
| **Verified Reviews seal** | Compact horizontal lockup: disc, rating, stars, count | "4.8 ★★★★★ 59 verified reviews" | At least 5 published verified reviews | Minimal (disc, rating, count, 28px tall); standard (adds stars, 36px) |
| **Store Trust Badge** | The pill that exists today: stars, verified average, count; adds a small "Certified" chip while certified | "4.8 (59 verified reviews) · Certified" | At least 1 published verified review; chip only while certified | Compact 32px, standard 40px |
| **Imagyn Certified seal** | Roundel: dot ring around a check, with a text lockup beside or below it | "Imagyn Certified" · "4.8 from 59 verified reviews" · "Checked 12 Dec 2026" | Store is certified now (§4.3) | Minimal (roundel only, 48px, with accessible name and tooltip); standard (roundel and two lines, 64px tall); expanded (adds the date line, 88px, for the trust panel) |

**Colour variants for every badge:** forest on light (`#1F3A34` on white or `#F6F5F2`), mint on forest
(`#BFE6CB` on `#1E3D35`), and monochrome that inherits the theme's text colour. Merchants pick a variant;
they cannot recolour the certified roundel freely, so a seal looks the same on every store.

**Reference geometry (roundel).** Illustrative, original, and small enough to inline:

```html
<svg viewBox="0 0 48 48" role="img" aria-label="Imagyn Certified">
  <circle cx="24" cy="24" r="23" fill="#1F3A34"/>
  <g fill="#BFE6CB">
    <circle cx="24" cy="7.5" r="1.6"/><circle cx="35.7" cy="12.3" r="1.6"/>
    <circle cx="40.5" cy="24" r="1.6"/><circle cx="35.7" cy="35.7" r="1.6"/>
    <circle cx="24" cy="40.5" r="1.6"/><circle cx="12.3" cy="35.7" r="1.6"/>
    <circle cx="7.5" cy="24" r="1.6"/><circle cx="12.3" cy="12.3" r="1.6"/>
  </g>
  <path d="M16.5 24.5l5 5 10-11" fill="none" stroke="#FAF8F3" stroke-width="3"
        stroke-linecap="round" stroke-linejoin="round"/>
</svg>
```

The Verified Buyer mark is the same check on a plain 14px disc with no ring. The Verified Reviews seal
uses the disc at 20px followed by text. Mobile versions are the minimal forms; nothing shrinks below 11px
text. Every badge has a text label or an accessible name; none conveys its meaning by colour alone.

### 5.2 Placement rules

| Location | Verified Buyer mark | Verified Reviews seal | Store Trust Badge | Imagyn Certified seal |
|---|---|---|---|---|
| Beside an individual review (all widgets) | **Yes**, when that review is verified | No | No | No |
| Product Reviews summary | No | Optional line under the rating: "59 of 128 reviews are from verified buyers" | No | No |
| Product page near the rating | No | No. The Rating Badge shows the all-reviews rating; a second rating beside it confuses | Optional, below the buy button | No |
| Store Reviews / Reviews Summary widget | No | **Yes**, beside the average | No | Optional, minimal |
| Review Carousel | On each verified card | No | No | No |
| Video Carousel | On each verified card | No | No | No |
| Footer | No | No | **Yes**, compact | **Yes**, minimal or standard. Primary home of the seal |
| Homepage social-proof section | No | Yes | Yes | Yes, standard |
| Trust details panel and public certificate page | Shown in the review list | Yes | n/a | **Yes**, expanded, with the full explanation |
| Product cards in collections | No | No | No | No |
| Checkout, cart, emails, ads | No | No | Downloadable, later (P4) | Only while certified; downloadable copies must carry the check date |

**Why not everywhere.** The certified seal describes the store, so it belongs where the store presents
itself (footer, homepage, trust page), once per page. Repeating it beside every review would imply each
review was certified. The Verified Buyer mark is the opposite: it describes one review and appears only
beside that review.

### 5.3 Install, customize, remove

| Badge | Install | Customize | Remove |
|---|---|---|---|
| Verified Buyer mark | Automatic in every review widget | App: show or hide store-wide; label text is fixed | Hide in the app |
| Verified Reviews seal | A design option of the Trust Badge block ("Verified reviews seal"), and a switch inside Store Reviews | App: variant and size. Theme editor: alignment and spacing | Delete the block or switch it off |
| Store Trust Badge | Trust Badge block (default design) | App: variant, size, show the Certified chip. Theme editor: alignment, spacing | Delete the block |
| Imagyn Certified seal | A design option of the Trust Badge block, selectable only while certified (the option is visible but explains what is missing otherwise). Footer placement through the theme editor's footer group, or a Liquid snippet for themes whose footer takes no app blocks | App: variant and size only | Delete the block. Removed automatically when certification lapses |

**Widget versus illustration.** The admin catalog card and the marketing site currently draw a seal reading
"Verified Store · Certified by Imagyn" regardless of the store's status. Artwork may stay decorative, but
it must use the real badge wording ("Imagyn Certified") and the card must show the store's actual status
beside it (for Verve today: "Not certified — 1 of 4 requirements not met").

---

## 6. Merchant customization system

### 6.1 What Judge.me does (verified in its admin)

- **Global:** one primary colour ("used for the star colour, buttons, links … on all widgets and emails"),
  rating icon (A), verified checkmark toggle (A).
- **Core widgets** (Review Widget, badge, floating tab, pop-up, medals, counters) are styled **in the
  Judge.me admin**: grouped accordions (Color and styling, Text, Widget header, Reviews section, Advanced)
  beside a full-width live preview with a sample/real data switch and desktop/mobile toggle. Colours
  default to the brand colour, with "Reset to Branding settings". Most styling controls are paid and shown
  disabled with a star. Custom CSS (A, 1,000 characters). The install card says fallback states and
  store-review options are set "in the Theme Editor settings".
- **Newer widgets** (Cards, Testimonials and Videos carousels, Grid, Snippets, AI Summary, FAQs) are
  configured **only in the Shopify theme editor**. Their gallery cards say "Flexible styling in the Shopify
  Theme Editor" and have no Customize button.
- **Per-theme gallery** with a theme selector, an app-embed warning, and Install disabled until it can work.

So Judge.me has the same split Imagyn is worried about, and it is less consistent than Imagyn's. This is
an area to lead, not to copy.

### 6.2 The Imagyn model: one rule

> **The Imagyn app decides how reviews look and behave. The Shopify theme editor decides where they go.**

| Layer | Owns | Examples |
|---|---|---|
| **1. Brand** (app, global) | Tokens used by every widget and email | Accent, star colour, text, surface, border, radius, heading and body size scale, font (theme's by default) |
| **2. Style preset** (app, global) | A named, complete set of tokens | Minimal, Soft, Editorial, Dark. One click applies it everywhere |
| **3. Widget settings** (app, per widget) | Behaviour, content and per-widget look | Layout, what to show, sort, counts per page, autoplay, plus an optional brand override for that widget |
| **4. Placement settings** (theme editor, per block instance) | Where and how big on that page | Heading text, max width, alignment, spacing, number of items, which product |
| **5. Placement override** (theme editor, per block instance, optional) | A deliberate exception for one placement | "Use different colours for this block" |

**Hierarchy when settings overlap:** defaults < brand < preset < widget settings < placement override.
A higher layer applies only when it was explicitly set.

**One-button branding.** "Match my theme": the admin preview iframe already loads the storefront; add a
step that reads the theme's button, text and background colours and heading font from the live storefront's
computed styles and proposes a brand. The merchant confirms. (The Admin API cannot supply these: there is
no `Shop.brand` field, as recorded in the gap matrix §6c.) Free stores get the accent and star colour;
the full token set and presets remain Pro.

### 6.3 Resolving today's overlap

Today the precedence is: theme-editor attribute if present, else the app's value, else the default, and
Liquid emits an attribute only when the setting differs from its schema default. Two defects follow:

1. A merchant cannot use the theme editor to force a value that equals the schema default over a
   different app value.
2. Nothing tells the merchant which side is winning. Product Reviews still has four colours, a radius and
   two font sizes in the theme editor that silently beat Brand Studio.

**Specified change, backward compatible**

- Each block that has overlapping appearance settings gains one checkbox: **"Use custom style for this
  block"** (default off). Appearance settings in the block apply only when it is on.
- **Migration without breaking live stores:** a block whose saved appearance settings differ from their
  defaults behaves as if the box were on, exactly as today. No live storefront changes. [EXT]
- The app editor for that widget shows a fixed note: "A block in your theme can override these settings.
  Check the block's 'Use custom style' option", with a deep link to the theme editor.
- New appearance controls are added to the app only, never to block schemas.
- Block schemas keep placement settings only for new blocks: heading, width, alignment, spacing, counts.

### 6.4 Previews

Every editor uses the existing `PreviewFrame` pattern (real storefront scripts in an iframe, drafts posted
by message): desktop, tablet and phone widths; a **sample data / my reviews** switch (Judge.me has this;
Imagyn previews use fixtures only); and a light/dark background toggle. The preview must show the Pro gate
honestly for Free stores rather than rendering a widget they cannot publish.

**Saved means live.** After a save, the editor shows "Live on your storefront" with the time, and a
"View on storefront" link. Settings are served from the storefront API, so no theme republish is needed.

### 6.5 Installation status and theme compatibility

| Need | Today | Specified |
|---|---|---|
| Is the app embed on? Is each block placed? | App Bridge `shopify.app.extensions()` summarised to one status; plus a server fetch of the storefront looking for markers, which fails on password-protected stores and cannot see three widgets (video carousel, trust badge, floating reviews) | Per-block status from `shopify.app.extensions()` first (no scope, works on password-protected stores while the app is open). Storefront fetch as secondary evidence. Add the three missing markers. Show one line per card: "On your theme · Product page", "Not added", or nothing when unknown |
| "Can't check" noise | Seven cards show an orange "Can't check" badge and a paragraph on Verve | One banner at the top of the page; cards stay clean |
| Theme compatibility | None | A check per widget run from the preview iframe against the live theme: collection card selector found, product form found, page width, font inheritance. Report "Works with your theme" or the specific miss |
| Online Store 2.0 requirement | Implicit | State it once: app blocks need a 2.0 theme; offer the Liquid snippet fallback for vintage themes (P3) |

### 6.6 Fallback and rollback

- **Settings history:** keep the last ten saved versions per widget with "Restore". The `Widget` row is JSON
  already; store versions in a small history table [DB] or a capped JSON array (no migration).
- **Reset:** "Reset to brand" per widget, "Reset to preset" for the brand.
- **Safe defaults:** a missing or malformed setting falls back to the default, never to a broken render
  (already true through `normalizeStorefrontWidgets`).
- **Extension releases:** unchanged process: `shopify app deploy --no-release`, read the build output,
  release, verify on a live storefront; rollback is releasing the previous version.

---

## 7. Admin UX improvements

Measured against the approved design system (forest and warm neutrals on app-owned surfaces, Shopify-native
controls, sentence case, no fabricated numbers).

| # | Finding (seen in the running admin on Verve unless noted) | Change | Priority |
|---|---|---|---|
| A-1 | Two admins are in production: the redesign for Verve, the legacy screens for every other merchant | Roll the redesign out in stages after P0 (§11). Legacy screens then come out | P1 |
| A-2 | Reviews "New" and "Edit", billing and support have no redesigned screen | Rebuild the review form with the locked fields from §4.1 | P0 (form), P2 (rest) |
| A-3 | Widgets catalog: seven orange "Can't check" badges with a repeated paragraph dominate the page | One page-level banner (§6.5) | P2 S |
| A-4 | Widgets catalog: descriptions run to six lines and differ in length, so cards are ragged | One sentence each; details move into the editor | P3 S |
| A-5 | Trust Badge card artwork reads "Verified Store · Certified by Imagyn" while the store is not certified | Real wording and live status (§5.3) | P0 S |
| A-6 | Trust page: "Calculating" is shown for the payment pillar on a 43-month-old store with no recent orders, with no indication it will never resolve by waiting | Say what is needed: "Waiting for a completed order" | P1 S |
| A-7 | Trust page explains "You cannot set any of it by hand", which is untrue while the verified checkbox exists | True after §4.1 | P0 |
| A-8 | Questions tab leads to a screen nothing can populate | Hide until built | P0 S |
| A-9 | Billing lists "Coming soon" features on the paid plan | Remove | P0 S |
| A-10 | Settings: every section is a form. Judge.me's summary-row pattern (label, current value in plain words, chevron) reads faster | Adopt for Requests, Rewards and Moderation index rows | P3 M |
| A-11 | Analytics leads with totals. Collection rate (requests sent → reviews received) is the number a merchant can act on | Make it the headline tile; tiles select the chart | P2 M |
| A-12 | Setup guide marks "widget configured" complete when a settings row exists | Use real install status (§6.5) | P2 S |
| A-13 | Request trigger dropdown lists four "(Coming soon)" options | Remove until built | P0 S |
| A-14 | Stale navigation path in the Store AI Summary card copy | Fix copy and link (§3.9) | P0 S |
| A-15 | Each editor should name what is controlled in the theme editor, with a deep link | §6.3 | P2 S |

**Not recommended:** a searchable settings sidebar, a Resources menu, per-theme widget configuration, or
matching Judge.me's 21 settings sections. They add surface without adding capability at Imagyn's size.

---

## 8. Video Reviews Carousel specification

### 8.1 Judge.me's Videos Carousel (verified from documentation)

Free. Configured only in the theme editor. Two styles (Highlight, Perspective). Each photo or video becomes
its own card. "Videos only" mode needs at least three published video reviews; other modes mix photos or
any review. Autoplay toggle. Selecting a card opens a popup with the full review and a product link. Up to
30 items. How Judge.me hosts, transcodes and thumbnails video is not documented.

### 8.2 Imagyn today

Pro. Section block. Portrait cards (9:16 default) on a scroll-snap track; 4 / 2 / 1.2 cards per
breakpoint; poster from Shopify's video preview, falling back to the product image; tap to play inline
with native controls; one video plays at a time; off-screen videos pause; arrows, dots, arrow keys, Home
and End; per-card error message; hides when empty or locked. Verified in real Chrome at 320, 390, 768 and
1280px. Not yet seen on a live merchant storefront.

### 8.3 Target experience

**Layouts**

| Layout | Use | Behaviour |
|---|---|---|
| Portrait rail (default) | Phone-shot reviews | 9:16 cards, 4 / 2.2 / 1.2 per breakpoint, the partial card signals more to swipe |
| Landscape rail | Screen recordings, unboxings | 16:9 cards, 3 / 2 / 1.1 |
| Spotlight | Few, strong videos | One large player with a thumbnail strip beside it (desktop) or below it (mobile) |
| Grid | Dedicated reviews page | 4 / 3 / 2 columns, no horizontal scroll, "Show more" |

**Aspect ratio and cropping.** The card ratio is a setting (9:16, 4:5, 1:1, 16:9). The poster and inline
video use `object-fit: cover`, centred. When a video's own ratio differs from the card's by more than about
30% (landscape video in a portrait card), the expanded viewer shows it uncropped (`contain`) on a dark
ground. Width and height are already stored per media item.

**Posters.** Always a real frame of the video. Source order: Shopify's generated preview image → a frame
captured in the browser at upload time (new, stored as `thumbnailUrl`) → the dark tile with a play mark.
Never the product image as a stand-in for the video's poster: it misrepresents what will play (today's
fallback does this when `showProductImage` is on; change it). Posters are requested at the rendered size
with `srcset`, lazy-loaded, with explicit dimensions so nothing shifts.

**Playback**

- Tap or click plays inline, with sound, and shows native controls. The play overlay is the whole poster.
- Only one video plays at a time. Starting another pauses the first. Scrolling a playing card out of view
  pauses it.
- An **expand** control opens a full-screen viewer: the video uncropped, the review text, reviewer,
  Verified Buyer mark, product row with a link, and previous/next. On phones the viewer is vertical-swipe
  between videos. Escape or the close button returns focus to the card.
- **Optional muted preview** (off by default): the card nearest the centre plays muted and looped while in
  view. Never with sound, never under `prefers-reduced-motion`, never on a data-saver connection
  (`navigator.connection.saveData`), and with a visible pause control (WCAG 2.2.2).
- No autoplay with sound, ever.

**Navigation**

- **Touch:** native horizontal scrolling with snap and momentum. No custom drag handler.
- **Desktop:** previous and next buttons, disabled at the ends; arrow keys, Home and End when the rail has
  focus; a focused video keeps its own keys. Trackpad horizontal scroll works natively.
- **Pagination:** dots up to seven pages, then a "3 / 12" counter.
- **Screen readers:** the rail is a labelled region; each card is a list item named "Video review by Amelia
  R., 5 out of 5 stars"; play buttons are named "Play video review by Amelia R.".

**Loading performance.** No video bytes before interaction (`preload="none"`, `src` attached on first
play; already true). Posters lazy-load. The script is deferred and under 10 KB compressed. No layout shift.
Target: the widget adds no more than 50 ms of main-thread work on a mid-range phone.

**Card content.** Poster, play overlay, duration chip (needs a stored duration [DB]), then below the media:
stars, two lines of review text with "Read more" opening the viewer, reviewer name with the Verified Buyer
mark, and the product row (thumbnail, name, link). Each element can be switched off.

**Multiple videos per review.** Uploads allow one video per review, so each review is one card. The API
returns a `media` array and the script takes the first item with no explicit ordering; order the query by
creation time so the choice is stable (P1 S). If multi-video uploads are ever allowed, each video becomes
its own card, as Judge.me does.

**Empty, locked and failure states.** No eligible videos: render nothing (default) or the merchant's
message. Fewer than three videos: centre the cards instead of leaving a half-empty rail. A video that fails
to load: the card shows "This video isn't available right now" with a retry control, and the rail keeps
working. Free plan: render nothing on the storefront; the admin shows the Pro gate.

**Merchant controls.** *App:* layout, card ratio, cards per breakpoint, card radius and gap, play-button
style, what each card shows, text length, muted preview, arrows and dots, colour scheme, video source
(all, featured only, current product). *Theme editor:* heading, subheading, width, alignment, number of
videos, empty behaviour.

### 8.4 Gaps

| # | Gap | Priority |
|---|---|---|
| V-1 | Archived video reviews still appear (`getVideoReviews` omits `archivedAt`) | P0 S |
| V-2 | Product image used as the poster when Shopify has no preview | P1 S [EXT] |
| V-3 | No expanded viewer; long reviews are cut at 120 characters with no way to read on | P1 L [EXT] |
| V-4 | No "current product" source, so it cannot be used well on product pages | P2 M |
| V-5 | Landscape, spotlight and grid layouts | P3 L [EXT] |
| V-6 | Browser-captured poster at upload; duration stored | P2 M [DB] |
| V-7 | Muted preview option | P3 M [EXT] |
| V-8 | Arrow keys inside a focused video still move the rail | P2 S [EXT] |
| V-9 | Never seen on a live merchant storefront. Needs one consenting Pro merchant or the test store with a local session | P0 (verification) |
| V-10 | Judge.me offers its video carousel free. Decide whether Pro gating is a selling obstacle | Owner decision |

---

## 9. Responsive and accessibility requirements

**Storefront (every widget, every release)**

- Widths 320, 390, 768, 1024, 1280 and 1440: no horizontal page scroll; no clipped text; touch targets at
  least 44px on coarse pointers and 24px elsewhere.
- WCAG 2.2 AA: text contrast 4.5:1, non-text 3:1, visible focus, names that include visible text (2.5.3),
  no content conveyed by colour alone, pause control for anything moving for more than five seconds.
- Full keyboard operation; Escape closes panels, drawers, lightboxes and viewers and restores focus.
- `prefers-reduced-motion`: no smooth scrolling, autoplay or muted previews.
- Works with the theme's fonts and on a dark theme background; merchant colour choices below 3:1 (stars) or
  4.5:1 (text) trigger a non-blocking warning in the editor.
- Right-to-left layouts: P3, needed before marketing to Arabic or Urdu storefronts.
- axe: zero serious or critical findings on the preview for all ten widgets and on a live product, home and
  collection page.

**Admin**

- Content widths 390, 768, 1040 and 1440 with no horizontal page scroll; tables drop columns by priority.
- Polaris controls for every standard control; brand colour only on app-owned surfaces.
- Live-region announcements for async results; no hydration warnings.
- Light and dark Shopify admin.

**Release gate (existing, keep):** unit tests, typecheck, build, 470 browser tests, then the storefront
sweep script at four widths with the local assets swapped into the production preview, then a live
storefront check after release.

---

## 10. Implementation gaps with affected files

| ID | Gap | Files | Size |
|---|---|---|---|
| T-1 | Manual "Verified purchase" checkbox | `app/components/reviews/ReviewForm.tsx`, `app/routes/app.reviews_.new.tsx`, `app/routes/app.reviews_.$id.edit.tsx`, `app/services/review.server.ts` (`updateReview` must ignore `verifiedPurchase`) | S |
| T-2 | CSV-request reviews marked verified | `app/routes/r.$token.tsx` (verify only when the request has `shopifyOrderId` and `shopifyLineItemId`), `app/routes/app.requests.tsx` (comment is already correct) | S |
| T-3 | Rating, reviewer name, body editable without trace | Same routes as T-1; new edit-log storage [DB] or JSON column | M |
| T-4 | Badge figures include unpublished verified reviews | `app/services/trustCertification.server.ts` (`refreshTrustCertification`, `calculateReviewPracticesPillar` must return published count and published average separately from the pillar ratio), `app/routes/api.reviews.trust.tsx` | S |
| T-5 | Trust panel histogram mixes all reviews with a verified headline | `app/routes/api.reviews.trust.tsx`, `extensions/.../assets/trust-badge.js` | S [EXT] |
| T-6 | Certification only rechecked on dashboard load | `app/services/reviewRequestScheduler.server.ts` (daily job), `trustCertification.server.ts` (grace fields) [DB for grace timestamps] | M |
| T-7 | "Verified Store" naming | `trust-badge.js`, `blocks/trust_badge.liquid` labels, `app/components/widgets/artwork/*` (Trust Badge), `widgetCatalog.shared.ts`, `trustCertification.presentation.ts`; website repo `imagyn-website` | S [EXT] |
| T-8 | Transparency pillar counts fresh Pending reviews | `trustCertification.server.ts`, plus a 14-day auto-publish job in the scheduler and `moderationRules.server.ts` | M |
| T-9 | Incentivised reviews not disclosed | `app/routes/api.reviews*.tsx` (add `rewarded`), `imagyn-appearance.js` (shared renderer), all review-rendering scripts, `reviewSite.server.ts` | M [EXT] |
| T-10 | Verification evidence on the review | `prisma/schema.prisma`, `review.server.ts`, `r.$token.tsx`, backfill script (dry run first) | M [DB] |
| T-11 | Email-confirmed web reviews with order match | New service `reviewVerification.server.ts`, new public route for the confirmation link, `api.reviews.tsx`, a new email template in `app/services/notifications/` | L [DB] |
| T-12 | "How reviews are collected and verified" note | New endpoint or addition to `api.reviews.tsx`; `reviews-widget.js`, `trust-badge.js` | M [EXT] |
| T-13 | Public certificate page | `app/routes/reviews-site.$slug.tsx` family, `reviewSite.server.ts` | M |
| C-1 | No refund or cancellation handling | `shopify.app.toml` (webhooks), new `webhooks.refunds.create.tsx`, `webhooks.orders.cancelled.tsx`, `review-request.server.ts`; interim: financial-status check in `dispatchRequestEmail` | M [SCOPE] |
| C-2 | No honeypot or timing check | `reviews-widget.js`, `api.reviews.tsx`, `r.$token.tsx` | S [EXT] |
| C-3 | No server length caps | `review.server.ts` (`validateReviewInput`) | S |
| C-4 | No `List-Unsubscribe` header | `app/services/notifications/resend.server.ts` | S |
| C-5 | Web-review policy setting (everyone / verified only / off) | `moderationRules.server.ts`, `app.settings.moderation.tsx`, `api.reviews.tsx` | M [DB] |
| D-1 | 50-review ceiling in Product Reviews | `app/routes/api.reviews.tsx`, `review.server.ts` (`getProductReviews` cursor), `reviews-widget.js` | M [EXT] |
| D-2 | Sort options and rating filter | Same as D-1 | M [EXT] |
| D-3 | "Filters & Sorting" label | `reviews-widget.js` | S [EXT] |
| D-4 | Structured data stale after auto-approve | `review.server.ts` (call `syncProductStructuredData` wherever a review becomes published), `api.reviews.tsx`, `r.$token.tsx` | S |
| D-5 | Archived video reviews shown | `review.server.ts:430` | S |
| D-6 | Store Reviews naming and button | `blocks/store_reviews.liquid`, `store-reviews.js`, `widgetCatalog.shared.ts` | S [EXT] |
| D-7 | Q&A has no storefront half | Hide: `WorkspaceTabs` config and `app.questions.tsx` nav entry. Build: new block or tab, `api.reviews.questions.tsx`, `question.server.ts` | S / L [EXT] |
| M-1 | Block-level "Use custom style" and precedence | All `blocks/*.liquid` with appearance settings, `imagyn-appearance.js` (`resolveSetting`), `review-carousel.js`, `trust-badge.js`, `reviews-widget.js` | L [EXT] |
| M-2 | Per-block install status and missing markers | `themeExtensionStatus.shared.ts`, `widgetInstallDetection.server.ts`, `WidgetsScreen.tsx` | M |
| M-3 | Sample/real data switch in previews | `app/routes/widget-preview.storefront.tsx`, `widget-preview.carousel.tsx`, `PreviewFrame.tsx` | M |
| M-4 | "Match my theme" | `PreviewFrame.tsx`, `app.appearance.tsx`, `appearance.shared.ts` | L |
| M-5 | Settings history and restore | `widget.server.ts`, `storefrontWidgets.shared.ts` | M |
| A-* | Admin items | §7 names each screen | — |
| V-* | Video carousel items | `video-reviews-carousel.js`, `imagyn-component-video-carousel.css`, `blocks/video_reviews_carousel.liquid`, `api.reviews.video-carousel.tsx`, `storage/shopifyFiles.server.ts` | — |

Housekeeping found on the way (S each, no behaviour change): stale comments in
`webhooks.fulfillments.create.tsx:30`, `permissions.ts:107` and `reviewSite.server.ts:131`; the unused
`Achievement` model and `Store.rewardMinRating`; `docs/THEME_EXTENSION_RELEASE.md` has no entries for
versions 112 and 113.

---

## 11. Prioritized roadmap

### P0 — broken, misleading or unsafe (before any wider rollout)

| Order | Item | IDs | Size | Needs |
|---|---|---|---|---|
| 1 | Remove the manual verified checkbox; lock rating, reviewer name and verified on edit | T-1, T-3 (lock only) | S | Railway deploy |
| 2 | CSV-request reviews are not verified | T-2 | S | Railway deploy |
| 3 | Archived video reviews off the storefront | D-5 | S | Railway deploy |
| 4 | Badge figures from published verified reviews; label the histogram | T-4, T-5 | S | Deploy + [EXT] |
| 5 | Daily certification recheck (grace period follows in P1) | T-6 (recheck only) | S | Railway deploy |
| 6 | Rename "Verified Store"; real status on the admin card; fix the explainer text | T-7, A-5, A-7 | S | Deploy + [EXT] + website |
| 7 | Disclose rewarded reviews to shoppers | T-9 | M | Deploy + [EXT] |
| 8 | Honeypot and minimum fill time; server length caps | C-2, C-3 | S | Deploy + [EXT] |
| 9 | Remove things that promise what does not exist: Questions tab, "Coming soon" plan features and triggers, "Filters & Sorting" label, Store Reviews wording, stale AI summary path | A-8, A-9, A-13, A-14, D-3, D-6 | S | Deploy + [EXT] |
| 10 | Interim refund guard: check order financial status before sending a request | C-1 (interim) | S | Railway deploy |
| 11 | See the Video Carousel and Trust Badge on a real storefront | V-9 | S | A consenting merchant or a local test session |

One data question must be answered before item 1 ships: **existing reviews that were hand-marked verified**.
A read-only count comes first (reviews with `verifiedPurchase = true` and no order-linked request). Then an
owner decision: leave them, or reset them. Resetting is a production data change and needs explicit
approval with a dry run.

Total: about two weeks. Two theme-extension releases (group items 4, 6, 7, 8 and 9 into one or two).

### P1 — essential functional parity

| Item | IDs | Size | Needs |
|---|---|---|---|
| Verification evidence on the review, with backfill | T-10 | M | [DB] |
| Email-confirmed, order-matched web reviews | T-11 | L | [DB]; `read_all_orders` for orders older than 60 days [SCOPE] |
| Transparency pillar: 14-day rule, auto-publish, grace periods and merchant emails | T-8, T-6 | M | [DB] |
| "How reviews are collected and verified" note | T-12 | M | [EXT] |
| Refund and cancellation webhooks | C-1 | M | [SCOPE] |
| Product Reviews: real pagination, sort options | D-1, D-2 (sort) | M | [EXT] |
| Structured data synced on every publish | D-4 | S | — |
| `List-Unsubscribe` header | C-4 | S | — |
| Web-review policy setting | C-5 | M | [DB] |
| Video: stable media order, honest poster, expanded viewer | V-2, V-3 | L | [EXT] |
| Google Shopping: confirm the path after XML feeds end (2027-01-15) | — | S research | — |
| Roll the redesigned admin out to all merchants, in stages | A-1 | M | Owner approval per stage |

### P2 — merchant customization and UX

M-1 (block "Use custom style" and visible precedence), M-2 (install status), M-3 (sample/real preview data),
M-5 (settings history), T-13 (public certificate page), rating filter and pinned reviews (D-2, PR-6), Store
Reviews list (SR-2), store-review type (SR-3, [DB]), carousel review sources (3.4, V-4), Flow "request
ready" trigger, analytics headline (A-11), setup guide accuracy (A-12), catalog clean-up (A-3), delivered
trigger and combined per-order emails, review link and QR, Q&A storefront half (D-7).

### P3 — premium design

The badge family in production SVG (§5), video layouts and muted preview (V-5, V-7), multi-step review
form, summary-row settings (A-10), catalog copy (A-4), single-star badge variant, Liquid snippet fallback,
right-to-left support, low-rating contact step.

### P4 — differentiators

"Match my theme" one-button branding (M-4), import verification by order match, Shop app sync (unlocked by
order-linked reviews), custom questions, sentiment and topics, revenue attribution, Klaviyo events, pop-up
reviews, per-product request timing, multiple request templates, downloadable badges.

### Quick fixes versus substantial backend work

| Quick (no schema, days) | Substantial (schema, scopes or new subsystems) |
|---|---|
| All of P0 except T-9 | T-10, T-11 (verification model and email-match flow) |
| C-3, C-4, D-4, D-5, A-items | C-1 (webhooks and scope approval) |
| V-1, V-2, V-8 | D-1 with D-2 (pagination and filters across API and widget) |
| T-4, T-5, T-7 | M-1 (precedence across every block and script) |
| | SR-3, Q&A, custom questions |

---

## 12. Acceptance criteria and real Shopify test scenarios

Run on the isolated test store with a local database unless a row says otherwise. Production checks are
view-only.

### 12.1 Trust and verification

| # | Scenario | Expected |
|---|---|---|
| TV-1 | Open "New review" in the admin | No verified control. The saved review has origin "Added by the store" and no Verified Buyer mark on the storefront |
| TV-2 | Edit a customer's verified review | Rating, reviewer name, date and verified are read-only. A body change is saved, logged, and the storefront shows "Edited by the store" |
| TV-3 | POST the edit action by hand with `verifiedPurchase=true` | Ignored. The stored value does not change |
| TV-4 | Create a request from a CSV row, open its link, submit a review | Review is not verified |
| TV-5 | Create a request from a real order, submit the review | Verified Buyer; `verificationSource = request_order`; order ids stored |
| TV-6 | Submit a second review for the same order line | Accepted but not verified (one purchase verifies one review) |
| TV-7 | Submit a web review with an email that has an order for that product; click the confirmation link | Becomes Verified Buyer (`email_order_match`) |
| TV-8 | Same with an email that has no matching order | Stays unverified; no error shown to the shopper |
| TV-9 | COD order, fulfilled, review submitted from the request | Verified Buyer |
| TV-10 | Order fully refunded before the request is due | Request is cancelled and never sent |
| TV-11 | Store with 20 verified reviews, 2 rejected, 3 pending for 2 days | The three fresh Pending reviews are left out, so Transparency is 15 published of 17 decided (88.2%), not 15 of 20. The Trust page shows that figure and lists the two rejected reviews |
| TV-12 | A verified review left Pending for 14 days with no hold rule matched | Auto-published; merchant notified |
| TV-13 | Trust Badge on a store with 59 verified reviews of which 45 are published | Badge reads 45 and the average of those 45; the panel says the same |
| TV-14 | Hide verified reviews until the published share drops below 95% | Merchant emailed; seal stays for 7 days, then disappears from the storefront without the merchant opening the app |
| TV-15 | Restore the reviews during the grace period | Grace ends; seal stays |
| TV-16 | Merchant does not open the app for 3 days | Certification "last checked" is under 24 hours old |
| TV-17 | A review that earned a reward | Shows "Received a reward for this review" in Product Reviews, both carousels, the floating drawer and the public page |
| TV-18 | Search the storefront, admin and website for "Verified Store" | No results |
| TV-19 | Open "How reviews are collected and verified" | States the verification method, the published share of verified reviews, and that rewards are labelled |

### 12.2 Storefront widgets

| # | Scenario | Expected |
|---|---|---|
| W-1 | Product with 120 approved reviews | All 120 reachable through pagination; the count matches |
| W-2 | Sort by lowest rating; filter to 1 star from the histogram | Correct order and subset; the state is announced to screen readers |
| W-3 | Archive a video review | It leaves the Video Carousel within one page load |
| W-4 | Auto-approved 5-star review on a product that had a 4.0 average | The product's JSON-LD rating updates without any admin action |
| W-5 | Change a carousel setting in the app, save, reload the storefront | The change is live with no theme action |
| W-6 | Set a block's "Use custom style" and a colour | That block differs; other blocks and other widgets follow the app |
| W-7 | An untouched live block after the M-1 release | Renders pixel-identical to before (screenshot comparison) |
| W-8 | Video Carousel at 320, 390, 768, 1280 | No horizontal page scroll; swipe, arrows, arrow keys, Home and End work; one video plays at a time; the poster is a frame of that video |
| W-9 | Open the expanded video viewer by keyboard | Focus is trapped; Escape closes it and returns focus to the card |
| W-10 | Submit the review form with the hidden field filled, or within one second | Rejected silently; no review created |
| W-11 | All ten widgets with axe at four widths, preview and a live theme | Zero serious or critical findings |
| W-12 | Free store with the Video Carousel block placed | Nothing renders on the storefront; no error |

### 12.3 Admin

| # | Scenario | Expected |
|---|---|---|
| AD-1 | Widgets page on a password-protected store | One banner explains the limit; cards show status from App Bridge or nothing; no repeated warnings |
| AD-2 | Trust Badge card on a non-certified store | Shows the store's real status, not a certified seal |
| AD-3 | Billing page | Every listed Pro feature exists |
| AD-4 | Any admin form save behind Railway's proxy | Succeeds (regression guard for the origin fix) |
| AD-5 | "Add to theme" for each of the ten widgets | Opens the theme editor with the right block or embed |
| AD-6 | Direct URL, reload and session expiry on every admin route | The page recovers inside the admin; the public sign-in form never appears in the frame |
| AD-7 | Active Pro subscriber on the billing page | "Downgrade to Free" goes to Shopify's plan page; a hand-made `select-starter` POST is refused |

### 12.4 Release rules (unchanged)

Every change keeps an untouched live block rendering as it does today. Database writes need explicit
approval each time, with a dry run first. Theme-extension releases follow `THEME_EXTENSION_RELEASE.md` and
are rolled back by releasing the previous version. `REDESIGN_SHOPS` changes only on the owner's instruction.

---

## 13. Final decision

**Already competitive with Judge.me.** Storefront rendering quality and accessibility; one brand system
across widgets and email; in-app widget settings with real previews; Email Studio on Free; import with dry
run and undo; AI summaries and reply drafts; hide-with-reason moderation with bulk actions; price.

**Still noticeably behind.** Verification integrity; collection depth (triggers, refunds, web-review
verification, store reviews, custom questions); review display depth (pagination, filters, Q&A);
integrations and syndication; analytics that explain revenue.

**Missing from the trust system.** Evidence-based Verified Buyer that no one can set by hand; figures that
count only published verified reviews; scheduled rechecks with a grace period; disclosure of rewarded
reviews; a statement of how reviews are verified; a public page that lets a shopper check the seal; and an
accurate name ("Imagyn Certified", not "Verified Store").

**Before wider merchant rollout.** All of P0 (§11). Then the first four P1 items (verification evidence,
email-matched web reviews, the Transparency rule with grace periods, and the verification note), because
they are what make the trust claims defensible under the FTC rule, the EU Omnibus directive and the UK
DMCC Act.

**Can safely ship later.** The rest of P1 after rollout begins; all of P2 to P4. In particular: new video
layouts, store reviews, Q&A, custom questions, integrations, "Match my theme".

**Differentiators worth building on.**

1. **Trust that cannot be gamed and can be checked**: certification that COD stores can earn, with a public
   certificate page and no manual override by anyone. Judge.me excludes COD-only stores.
2. **One place to style everything**: brand, presets and per-widget settings in the app, with the theme
   editor limited to placement. Judge.me's own model is split in two.
3. **Free-plan generosity where Judge.me charges**: floating reviews, email design, product groups.
4. **Import you can undo**, and later imports verified by order match.

**Recommended sequence for implementation** (each step is one reviewable change set, tests first, verified
on the preview and the test store, then released with a named rollback):

1. P0 server-only fixes that need no extension release: T-1, T-2, D-5, T-4, C-3, C-1 interim, T-6 recheck.
   One Railway deploy.
2. The read-only count of hand-verified reviews; owner decision on them.
3. P0 extension release A: T-5, T-7, D-3, D-6, C-2, and the trust explainer text. Admin copy fixes
   (A-5, A-8, A-9, A-13, A-14) in the same deploy.
4. P0 extension release B: rewarded-review disclosure (T-9).
5. Live verification of the Video Carousel and Trust Badge (V-9).
6. P1 schema change 1 (T-10) with backfill, behind a dry run. Then T-8 and T-6 grace periods.
7. P1 web-review verification (T-11) and the verification note (T-12).
8. Staged rollout of the redesigned admin (A-1).
9. Remaining P1, then P2 in the order listed.

Every step preserves existing merchant data, settings, billing and theme placements.
