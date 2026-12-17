# Night shift progress

Resume here. Every entry gives its evidence type: **unit** (mocked tests), **harness**
(Playwright on fixtures), **Verve** (real admin or storefront) or **prod** (production logs and
data).

## Live state (updated after the 2026-12-17 deploy)

- Railway `exemplary-clarity` / `imagyn-reviews`, deployment **`c1875846`** (commit **`11bdce5`**).
  The previous deployment was `2e842497` (commit `566e8d3`).
- Rollback for the code: redeploy commit `566e8d3` (`git push origin 566e8d3:main --force-with-lease`
  needs owner approval). Alternatively, revert `11bdce5` and push.
- `REDESIGN_SHOPS=*`.
- Theme extension `imagyn-reviews-119`.
- Rollback for the redesign: set `REDESIGN_SHOPS=verveonline.myshopify.com`.
- Rollback for code: redeploy commit `566e8d3`.

## Done, not yet deployed (working tree on `redesign/stage-1-foundations`)

1. **Dead first click after a page load (P0).**
   - Root cause, from prod logs and a Verve probe:
     - Reviews and Products ran their debounced search effect on mount. 280 ms after hydration
       it called `setSearchParams` with an unchanged URL, which is a real navigation.
     - That navigation re-ran the loader (prod logs show an extra `GET /app/reviews.data` after
       every full load) and swapped the table for skeleton rows during the round trip.
     - A click in that window landed on a skeleton and was lost. The navigation also dropped any
       `cursor` a deep link carried.
     - Verve probe: the table was a skeleton at 3.5 s after navigation and real rows by 4.8 s.
       The first click hit the skeleton; the next opened the review.
   - Fix: `app/components/ui/searchParamsForSearch.ts` navigates only when the search term
     really changed. Applied to `ReviewsScreen`, `ProductsScreen` and both legacy routes.
     (unit)
   - Related fix: Requests' always-mounted send modal fetched Shopify orders on every Requests
     page load. It now waits until the modal is first opened (`opened` prop).
2. **Coupons (P1).**
   - A campaign never activated in Shopify, with no codes issued, now shows **Delete draft**
     instead of End.
   - New intent `deleteDraft`, backed by `couponsService.deleteDraftCoupon`. It refuses
     anything with a Shopify discount or redemptions.
   - The modal wording now fits a draft ("Keep draft" / "Delete draft"); for a live campaign it
     reads "Keep campaign".
   - Evidence: unit tests, 25 for coupons plus the contract test.

3. **Imagyn Certified: shipping policy removed (P1).**
   - The policy pillar is now "Clear refund policy" only.
   - Payment-method rules were already COD-neutral.
   - Backend, presentation, preview copy and tests are updated.
   - The marketing site (reviews.imagyn.co, another repo) was not touched; its copy may still
     mention a shipping policy.
4. **Import verification (P0).**
   - `app/services/importVerification.server.ts` verifies an imported review only when all of
     these hold:
     - the reviewer's email has an order in this store;
     - the order is uncancelled and not voided;
     - it was placed before the review, with one day of grace;
     - it contains the reviewed product or a grouped one;
     - it does not already verify another review of that product.
   - COD orders count. The run writes `verificationSource: imported_verified` and
     `verifiedOrderId`.
   - The run is idempotent, because every write is guarded on `verifiedPurchase:false`.
   - It works in chunks of emails behind a cursor. It starts by itself after an import, and
     **Settings → Import reviews → Verify imported reviews** re-runs it and reports the results.
   - No new scopes and no migration: `imported_verified` was already a reserved value.
   - Evidence: unit tests (9) and harness tests (3).
5. **Email Studio logo (owner request).**
   - Shopify's brand logo (Settings → Brand) is read through the tokenless Storefront API, with
     no token and no new scope (verified live on Grace Store).
   - The sync had been switched off since 2026-11-08 because the Admin API has no `shop.brand`.
   - A password-locked store (Verve) answers "channel is locked". That is handled: the stored
     value is kept and the store is asked again after a day.
   - Email Studio waits for the logo so it appears on the first visit.
   - Limitation: a logo that exists only in a theme's header can't be read without `read_themes`.

## Katranonline audit (read-only, 2026-12-17)

**Database (prod, read-only):**
- 340 reviews: 339 imported from Judge.me in one batch (2026-12-16 21:18 UTC), plus 1 organic.
- 172 of the imported reviews are published; 0 are verified.
- All 339 have an email (313 distinct addresses).
- `sourceVerified` is null on all 339: no row carried Judge.me's `source=email` marker.
- Review dates run from 2025-05-13 to 2026-12-16. Only **16** are within 60 days, the
  `read_orders` window.

**Shopify order audit: blocked.**
- The store has **no Session row**, which points to an uninstall (the uninstall webhook deletes
  sessions).
- The app cannot query its orders until the merchant opens the app again.
- **Expected outcome:** at most about 16 reviews can match orders. The rest need
  `read_all_orders` (an owner decision: Shopify approval plus merchant re-consent).
- **No Katranonline record was written.**

## Deploy and verification (2026-12-17)

- **Gates before the push:**
  - unit tests: 3,306 passed;
  - Playwright: 518 passed;
  - typecheck, lint and build clean;
  - Prisma file-to-file diff empty (comment-only schema change).
- **One push, `11bdce5` → `main`**, deployed as `c1875846`.
  - Boot log: "No pending migrations to apply".
  - Scheduler started.
  - `REDESIGN_SHOPS=*` kept.
- **Verve, real admin:**
  - The first click on Reviews, about 5 s after navigation, opened the review straight away;
    before the fix the same probe failed.
  - Coupons: the "QA rollout test (delete)" draft was deleted through **Delete draft**. The
    modal read "Delete this draft? … nothing exists in Shopify".
  - Questions: the QA test question was hidden, with the reason "Other".
- **Import verification on Verve:**
  - Created a test order, **#1001**: Brown Ceramic Plate, payment pending (COD-style), new test
    customer `imagyn-qa-verify@example.com`. Shopify sent its order confirmation to that
    non-deliverable address.
  - The production order query by email returned the order, and the matching rules selected it.
    The no-order address got no match. (Read-only run inside the container.)
  - The CSV upload itself could not be driven: the file input sits inside the cross-origin app
    iframe.
  - The database write path is covered by unit tests only.
  - Order #1001 and its customer are left in place for a UI retest. Delete them when no longer
    needed.
- **Canvas:**
  - Created an unpublished **"Copy of Dawn" (Canvas)**, theme 195030548779, using Duplicate in
    Canvas. The live theme was not changed.
  - The Canvas editor renders the product page **without** the Imagyn blocks, as Shopify
    documents.
  - Storefront preview of the copy is behind Verve's storefront password, which was not entered,
    so storefront rendering in a Canvas theme is **unverified**.
  - The copy is left for the owner to preview or delete.
- **Production logs:** polled for about 10 minutes after the deploy.
  - 0 error, exception or 5xx lines.
  - Storefront traffic served for gracestoreofficial, purenutritiononline, qz1ykx-ak and
    verveonline.
  - `GET /app/reviews` was **no longer followed by a `.data` reload**.

## Pending / owner decisions

- [ ] **`read_all_orders`.** Needed to verify imports older than 60 days. It requires Shopify
  approval and every merchant to re-consent.
- [ ] **Katranonline.** The app currently has no session there, which suggests it was
  uninstalled. Once the merchant opens the app, they can run Verify imported reviews; expect at
  most about 16 matches.
- [ ] **Canvas storefront check.** Enter Verve's storefront password yourself, or approve its
  use, and preview theme 195030548779.
- [ ] **Marketing site copy** (other repo): remove the shipping-policy requirement from the
  certification wording.
- [ ] **Larger programme, not started:** widget overhaul, Brand Studio inheritance, one-click
  install and onboarding, premium video carousel.

## Canvas research (2026-12-17, primary sources)

- **Canvas themes are a new Liquid-first architecture** (`{% block %}` / `{% partial %}`)
  or Canvas duplicates of existing themes. Merchants cannot add or configure app blocks or app
  embeds in Canvas yet; Shopify says support is "coming soon"
  (help.shopify.com/en/manual/online-store/themes/canvas/requirements).
- **Existing blocks keep rendering.** A Canvas duplicate keeps the original's app blocks and
  embeds, and they render in preview and on the storefront (Shopify staff,
  community.shopify.dev/t/39026).
- **Apps cannot see Canvas themes.** They are hidden from the Admin API themes list and there
  is no supported identifier (staff, community.shopify.dev/t/38212).
- **Implication:** the app cannot detect, deep-link into or install blocks in a Canvas theme.
  The only honest test is a Canvas duplicate of a Verve theme that already has the blocks,
  checked in preview.
