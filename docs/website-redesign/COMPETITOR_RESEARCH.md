# Public website redesign: competitor research

Researched 2026-11-27 from the live sites. Judge.me is the structural benchmark; Loox, Okendo,
Shopify, Linear and Stripe were read selectively for presentation and craft. Nothing here
reproduces a competitor's copy, artwork or branding. Reference captures are in
`research-screenshots/` and are for internal comparison only.

## How it was gathered

| Source | Method | Coverage |
|---|---|---|
| judge.me home, `/app/widgets`, `/pricing`, `/app/product-reviews` | Headless full-page capture, plus heading and computed-type extraction | Complete, desktop |
| judge.me `/app/features`, `/app/ai-review-features`, `/app/photo-and-video-reviews`, `/integrations`, `/compare/loox-vs-judgeme`, `/compare/switch-provider`, `/solutions/starting-ecommerce`, all three mega menus, the widget "See examples" overlay, the mobile menu | Read in a normal browser session | Structure and headings, plus screenshots viewed live |
| loox.io, okendo.io, linear.app, stripe.com, shopify.com | Headless capture of the page and its fold | Home only |

**Limit, stated plainly.** After four pages Judge.me's bot protection began serving a "confirm
you are human" challenge to the headless browser. That was not bypassed. The remaining pages
were read in an ordinary browser session instead, so they have headings and observations but no
full-page capture on disk. Mobile was observed at roughly 810px and through the open mobile
menu, not at a true 390px. `/medals`, `/trust-manifesto`, `/customer-support`, `/compliance`,
`/email`, `/unboxed`, `/academy`, `/blog` and the success stories are known from the sitemap and
navigation only.

## Judge.me sitemap

```
/                                   Home
/app/product-reviews                Product (Product reviews)
/app/photo-and-video-reviews        Product (Visual reviews)
/app/store-reviews                  Product (Store reviews)
/medals, trust badge                Product (Trust Badge)
/email, /email/compare              Product (Judge.me Email, a second product)
/app/features                       Explore: every feature, by category
/app/widgets                        Explore: 22 widget cards
/app/ai-review-features             Explore: AI
/integrations, /integrations/*      Explore: directory plus per-partner pages
/unboxed, /app/changelog            Explore: latest features
/pricing                            Top level
/customer-support, /compliance      Why: support, security
/trust-manifesto, /authenticity     Why: trust ecosystem
/solutions/dropshippers | starting-ecommerce | scaling-ecommerce | shopify-plus
/compare/loox-vs-judgeme | yotpo | okendo | klaviyo-reviews | trustpilot
/compare/switch-provider            Migration hub
/success-stories/*                  Case studies
/blog, /academy, /events, /agencies, /media-kit, /api/docs, /help
/reviews                            Consumer side ("For consumers" toggle)
```

## Navigation

A utility toggle ("For merchants / For consumers") sits above the bar. The bar itself is four
entries: **Products**, **Why Judge.me**, **Pricing**, **Resources**, with one install button.

| Menu | Columns |
|---|---|
| Products | Product (Product reviews, Visual reviews, Store reviews, Trust Badge, Email) and Explore (Features, Widgets, AI review features, Integrations, Unboxed) |
| Why Judge.me | Why (pricing, support, security, integrations), Trust ecosystem, "Judge.me for" (four segments), Partners |
| Resources | Resources (blog, academy, playbooks, events, agencies, success stories) and Support (help centre, media kit, API) |

Each item is a label plus a five-word description. Panels are narrow and anchored under their
trigger, not full width. On mobile the same four entries become accordions over a full-screen
sheet with the install button pinned beneath them.

## Homepage sequence

1. Hero: one claim, a sub-line, install and "explore in 1 min". Beside it a framed widget
   demonstration that rotates through labelled widgets ("Cards carousel", "Media grid",
   "Video Carousel"). Four statistic pills underneath.
2. Customer logos, tabbed by store revenue band, with case-study links.
3. "The complete app": four alternating rows (collect, display, share, AI), each with a phone
   mock-up animation, one number and one link.
4. "Why": a heading that stays put while five cards scroll past (pricing, features, support,
   integrations, security).
5. Testimonial carousel from named stores.
6. Closing call to action with the statistic pills repeated.
7. A dark navy footer with nine link groups, partner badges and company registration.

## Feature page pattern (`/app/product-reviews`)

The most reusable idea on the site. After a hero and logos, the page is a run of identical
sections: a label, a two-tone heading, a short lede, then **a numbered accordion (01, 02, 03) on
the left that switches a product demonstration on the right**. Collect, display, share, reward,
analyse, AI. It ends with a definition block written for search, an FAQ and a call to action.
`/app/photo-and-video-reviews` and `/solutions/*` reuse the same parts.

## Widgets

`/app/widgets` is a hero with a video, then **22 cards in a three-column grid**, each with an
illustrated thumbnail, a name, two lines and "See examples". That link opens a lightbox of
**static screenshots from real stores**. There is no interactive preview anywhere on the site:
a merchant cannot change a colour, a corner or a layout before installing.

## Pricing

Two plan cards, then one long comparison table grouped into eight collapsible categories
(display, collect, import and sync, manage, SEO and social, integrations, customisation,
support), then a "pricing philosophy" statement, logos, FAQ and a call to action.

## Migration and comparison

`/compare/switch-provider` is a hub: reassurance, testimonials from switchers, links to each
comparison. Each `/compare/x-vs-judgeme` page runs: claim, what merchants say after switching,
why they switch, feature access, pricing model, integrations, security, a three-step switching
guide, FAQ.

## Visual language

| | Judge.me | Notes for IMAGYN |
|---|---|---|
| Display type | Gelica (a soft serif), 64px, weight 500, -0.02em | The brief rules out serifs. IMAGYN's equivalent is Geist at weight 500 with tighter tracking. |
| Body | A grotesque at 15 to 16px | Same register. |
| Colour | Navy text, mint and sky gradients on every feature panel, mint buttons | The gradient panels are the part most likely to read as generic. IMAGYN uses flat paper and one forest. |
| Shape | 16 to 24px panels, pill labels above every heading | IMAGYN drops the pill labels for a mono index line. |
| Motion | Phone mock-ups that loop; reveal on scroll; logo marquee | Purposeful where it shows the product, decorative elsewhere. |
| Proof | Merchant counts, review totals, GMV, logos, testimonials, security badges | IMAGYN has none of these yet and prints none. |

## The others, briefly

- **Loox**: a very loud italic headline over a strip of customer video. Widgets is a top-level
  nav entry, which IMAGYN adopts. Proof is carried by real customer media.
- **Okendo**: dark, enterprise, a lead form in the hero. Not the register for a $9.99 product.
- **Linear**: 64px at weight 510 with -0.022em tracking, and the product itself as the hero
  image. The source of the type treatment and of "show the real interface".
- **Stripe**: weight 300 display type, hairline grid lines, restrained colour. The source of the
  hairline-and-index editorial structure.
- **Shopify**: large type over full-bleed media and pill buttons.

## What IMAGYN takes, and what it does differently

Taken from Judge.me: the four-part information architecture, Widgets as its own destination,
the accordion-plus-demonstration feature pattern, segment pages, per-competitor comparison and
migration pages, a categorised pricing table, and a footer that works as a full index.

Done differently:

1. **A live playground instead of a screenshot lightbox.** The largest gap on Judge.me's site is
   the one IMAGYN can close with the product it already has.
2. **Demonstrations painted by the real storefront stylesheets**, not mock-ups.
3. **No statistics, logos or testimonials** until there are real ones. The numbers shown are
   properties of the product: ten widgets, five import routes, two prices.
4. **One flat colour system** from the redesigned app, with no gradient panels.

## Feature discoverability: Judge.me against IMAGYN

Status is from the app's code at `a273891`, not from older documents.

| Judge.me marketing feature | IMAGYN | Where it is discoverable |
|---|---|---|
| Review widget and star rating badge | Supported | Widgets menu, gallery, `/widgets/product-reviews`, `/widgets/rating-badge` |
| Collection and grid star ratings | Supported, one embed covers collection, search, featured and most related sections | `/widgets/collection-rating-badges` |
| Cards / reviews carousel | Supported | `/widgets/review-carousel` |
| Video carousel | Supported, Pro | `/widgets/video-reviews-carousel` |
| Store reviews | Different: a store-wide roll-up of product reviews, with no separate store review form | `/widgets/store-reviews` |
| Floating reviews tab | Supported | `/widgets/floating-reviews` |
| AI review summary | Supported, Pro, per product and per store | `/ai`, two widget pages |
| Trust badge | Supported, with four certification checks | `/trust`, `/widgets/trust-badge` |
| All reviews page | Equivalent: the public review site | `/public-review-site` |
| Verified reviews | Supported | Homepage, FAQ, `/guides/how-verification-works` |
| Photo and video reviews | Supported on every plan | Homepage, `/features/photo-video-reviews` |
| Review requests, automatic scheduling | Supported, one global delay | `/review-requests` |
| Automatic reminders | Supported, Pro, two reminders | `/review-requests`, pricing |
| Email template customisation | Supported, free (Email Studio) | `/review-requests` |
| Moderation, auto-publish, profanity filter | Supported: minimum rating and banned words | `/features/review-moderation` |
| Reply, AI reply | Supported; AI drafts in three voices on Pro | Homepage, `/ai` |
| Coupons and referrals | Supported | `/rewards` |
| Import from other apps | Supported: Judge.me, Loox, Stamped, Ali Reviews, CSV | `/import`, `/migrate/*` |
| SEO rich snippets | Supported (structured data) | `/integrations` |
| Google Shopping | Supported as a feed | `/integrations` |
| Shopify Flow | Supported: a review-created trigger | `/integrations` |
| Widget themes and colours | Supported, Pro (Brand Studio: five themes, four styles) | Playground, `/brand-studio` |
| Analytics | Supported | `/analytics` |
| Testimonial carousel, review snippets, pop-up reviews, happy customers page, reviews grid, counters, UGC Instagram | Not supported | Not advertised |
| Questions and answers, store and product FAQs | Admin queue exists; no storefront widget | Not advertised |
| Medals | Removed from the product | Removed from the site (see handover) |
| AI translations, 38 languages | Not supported | Not advertised |
| Amazon, Etsy, AliExpress, Google Business Profile import | Not supported | Not advertised |
| Meta, TikTok Shop, social push | Not supported | Not advertised |
| SMS, QR codes | Not supported | Not advertised |
| Custom email sender domain | Not supported (branded sender name only) | Stated as sender name, not domain |
| 160+ integrations directory | Not comparable: a handful of native integrations | `/integrations`, honestly small |
| SOC 2, ISO 27001 | Not held | Not claimed |

## Addendum, session 3: plan data from the Shopify App Store (read 2026-11-27)

The App Store listing is public, carries no bot challenge, and is what a merchant compares, so
it is now the source for every competitor row on `/compare/*` (`src/lib/comparisons.ts`).

| App | Plans as listed |
|---|---|
| Judge.me | Forever Free (unlimited reviews, photo and video, widget and badge, carousels, trust badge and medals, Google, Shop app, Etsy and Amazon sync, importer). Awesome $15 a month, 15-day trial: AI replies, summaries and translation, 130+ integrations, 16 widgets including Q&A and a reviews page, auto-reminders, coupons and referrals, Google Shopping, Meta and TikTok Shop, widget and email design with CSS. |
| Loox | Beginner, free up to 500 orders (requests and reminders, 17+ widgets, rich snippets, Shop app). Convert $49.99 a month with 300 orders, plus $50 per further 300 (AI summaries, stories, translation and replies, video reviews, bundles, referrals, Google/Meta/TikTok, API). Unlimited $299.99. 14-day trial. |
| Stamped | No free plan listed. $23 up to 200 orders, $99 up to 1,000, $199 up to 5,000, $399 up to 20,000. Photo and video collection and integrations on every tier. |

The previous `comparisons.ts` said Loox had no free plan and a $14.99 tier. Both were out of date.

### Imagyn's own listing does not match the product

`apps.shopify.com/imagyn-reviews`, read the same day:

| Listing says | Product does |
|---|---|
| Free: "Manual review requests" | Automatic requests after fulfilment are on Free |
| Pro: "Automatic review requests" | Same; this is not a Pro feature |
| Pro: "Photo reviews" | Photo and video reviews are on Free |
| Free: "Basic review widget" | Seven of ten widgets on Free |
| Feature tag "Q&A" | No storefront Q&A widget |
| 7-day trial | Correct |

The listing is edited in the Shopify Partner Dashboard and was not changed in this work.
Correcting it is recommended; until then the website and the listing disagree.

### Gaps in the earlier research, now closed or explained

Judge.me's own pages beyond the first four were read in a normal browser session (headings and
structure recorded above). Its full-page captures stop at four pages because its bot challenge
was not bypassed. No other competitor page was needed for the comparisons once the App Store
listings were used.
