# Theme extension release — prepared, not deployed

`extensions/imagyn-review-widgets` changes reach storefronts only through
`shopify app deploy` followed by a release of that version. A Railway deploy does not ship
them. Nothing below has been deployed; each step needs its own approval.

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

## Release steps (owner approval required)

1. `shopify app deploy` — creates a new app version including the extension. Review the
   version summary it prints before confirming.
2. Release that version from the Partner Dashboard (or accept the release prompt).
3. On Verve Online's storefront, check a product page with the Review Carousel block:
   - product row present on each card
   - any video review without a thumbnail shows the dark tile, not a broken image

`shopify app deploy` also pushes `shopify.app.toml`. Diff it against the released
configuration first; nothing in this pass changes it.

## Rollback

Release the previous app version from the Partner Dashboard. Theme app extension assets are
versioned with the app, so the earlier `review-carousel.js` returns with it. No data or
setting is migrated by this release, so rolling back loses nothing.
