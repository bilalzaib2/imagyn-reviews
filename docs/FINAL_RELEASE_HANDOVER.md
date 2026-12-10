# Final release — session handover

**Saved:** 2026-12-10
**Repository:** `/Users/bilalzaib/Code/imagyn-reviews` · branch `redesign/stage-1-foundations` (matches `main`)
**Scope:** the "Final release master prompt": verify admin fixes on Verve Online, fix the
carousel, release the theme extension, deploy the admin, keep the redesign on Verve only.

## Live state

| What | Live | Rollback |
|---|---|---|
| Admin (Railway `exemplary-clarity` / `imagyn-reviews`) | deployment `a2f7ee28`, commit `ea136aa` | `a4e558ae` (`cc02492`) |
| Theme extension | `imagyn-reviews-105` (commit `806c8a3`) | `shopify app release --version imagyn-reviews-103 --allow-updates` |
| Redesign flag | `REDESIGN_SHOPS=verveonline.myshopify.com` | unchanged — do not widen without a named, consenting merchant |

`shopify.app.toml` unchanged since 103. Shopify IP allowlist and the three Railway static
outbound addresses untouched. Release details: `docs/THEME_EXTENSION_RELEASE.md`.

## What shipped

- Carousel: product row on uncustomised blocks; video without thumbnail shows a dark tile;
  muted text 5.3:1 (was 2.4:1); keyboard-scrollable track; Liquid comment moved out of the tag.
- Admin: Requests customer column takes freed width (checkbox column was 325px on narrow
  screens); Questions product column moves under the question when cramped; delete
  confirmation modal; reply editor closes after publish; banned-words placeholder
  "For example: refund"; 24px link targets; larger checkboxes; Polaris fields use `onInput`.
- `scripts/backfill-product-review-stats.mjs`: dry run by default, `--shop` scoped,
  `--apply` needs `--backup`, `--restore` reverses, refuses remote DB without `--allow-remote`.

## Verification

- 2,999 unit tests, 465 Playwright tests, typecheck and build clean. Lint errors only in the
  untracked `prototype/` and gitignored extension `dist`.
- Real Verve admin checked at desktop and phone widths; storefront checked through the theme
  editor preview (storefront is password-protected; the password was never entered).
- Local harness ports: `PREVIEW_PORT=5287` (5199 is used by the `imagyn-reviews-websites`
  checkout); storefront harness on `python3 -m http.server 5391`.

## Waiting on the owner

1. **Product-stats backfill on Verve** (admin-only counts, production write). Run inside
   `railway ssh --service imagyn-reviews`:
   - dry run: `node scripts/backfill-product-review-stats.mjs --allow-remote --shop verveonline.myshopify.com`
   - apply: add `--apply --backup /tmp/stats-backup.json`; undo with `--restore <file>`.
2. **First live merchant** for the redesign: their `.myshopify.com` domain and confirmed consent.
3. **Test email send** (sends a real message).

## Known, not caused by this release

- Verve carousel cards show no product thumbnail: those products have no `featuredImage` stored.
- axe crashes the test browser on Email Studio's preview iframe at phone width; the rest of the
  screen passes with the iframe excluded.
