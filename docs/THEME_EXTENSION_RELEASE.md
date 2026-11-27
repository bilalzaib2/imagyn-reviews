# Theme extension release — prepared, not deployed

`extensions/imagyn-review-widgets` changes reach storefronts only through
`shopify app deploy` followed by a release of that version. A Railway deploy does not ship
them. Nothing below has been deployed; each step needs its own approval.

## What this release changes

Both changes are in the Review Carousel block only. No other block, Liquid file or schema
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

## Known storefront issues not in this release

Found by axe inside the carousel preview, which runs the storefront stylesheet. Both are
pre-existing and affect live stores today:

- **Contrast.** Review dates and the product name render `#a6a6a6` on white (2.4:1, under
  WCAG AA 4.5:1 for 13px text). The colour comes from the extension stylesheet's muted-text
  rule, not from the merchant's brand settings.
- **Keyboard access.** The carousel track is a scrollable region that cannot take focus
  (`scrollable-region-focusable`), so keyboard users rely on the arrow buttons alone.

Neither is fixed here, to keep this release to the two changes above. Both are candidates for
the next extension release.

## Before releasing

- [ ] `npx vitest run app/services/carouselStorefront.test.ts` passes
- [ ] `git diff <last released extension commit> -- extensions/` shows only the files above
- [ ] Open `tools/storefront-harness/index.html` from a static server at the repo root and
      check the carousel at desktop and 390px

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
