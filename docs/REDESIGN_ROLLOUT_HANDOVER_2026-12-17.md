# Redesign rollout to all merchants — session handover (2026-12-17)

The owner authorised rolling the redesigned admin out to every existing and future merchant.
It is now live for all stores.

## Live state

| What | Value |
|---|---|
| Railway project / service | `exemplary-clarity` / `imagyn-reviews` (production) |
| Active deployment | `2e842497` (2026-12-17 01:22 PKT), commit `566e8d3`, triggered by the variable change |
| Flag | `REDESIGN_SHOPS=*` (was `verveonline.myshopify.com`) |
| Theme extension | `imagyn-reviews-119`, unchanged |
| Migrations | none run; boot log: "43 migrations found … No pending migrations to apply." |

The earlier pause handoff gave the live deployment as `def0abe7`. That was wrong: `def0abe7` was
commit `374bc79`. Before this change, `566e8d3` was served by deployment `68cf684f`.

## What changed

**Only `REDESIGN_SHOPS`.** The variables were snapshotted before and after the change, and the
diff shows 22 keys before and after, with one value changed.

Nothing else was touched:

- no code, schema, migration, billing, email automation or security setting;
- no Shopify IP allowlist change and no change to the static outbound IPs (a service setting,
  which a redeploy does not alter);
- no change to any merchant's store.

## QA on Verve Online before the switch (real embedded admin)

**Desktop at 1440px.**

- The app navigation (Reviews, Requests, Widgets, Analytics, Settings) works. Home and the
  workspace tabs open.
- Saves were each made, checked after a reload, then reverted and checked again:

  | Area | Change | Result |
  |---|---|---|
  | Publishing & moderation | added a held word | "Settings saved."; persisted; cleared |
  | Request scheduling | first reminder 4 → 5 days, with automatic requests left off | persisted; restored to 4 |
  | Coupons | created a draft "QA rollout test (delete)" | created, then ended. Ending a draft makes no Shopify call. The ended row stays listed because there is no delete action |
  | Reviews | featured, then unfeatured "Image regression check" | toasts shown; restored |
  | Widgets → Product Rating Badge | turned off "Show the review count" | the preview updated live; saved; persisted; restored |

- Email templates, Questions and Brand & appearance all load with working previews.

**Phone width** (the narrowest the window would go, 507px):

- Shopify's mobile menu lists the app's pages.
- Home, Reviews, Requests, Widgets and Settings render with 0px horizontal overflow.
- Feature and unfeature work from the detail sheet.

No real emails were sent and nothing was activated in Shopify.

## After the switch

- Deployment `2e842497` reached SUCCESS. The boot log is clean: migrations are a no-op and the
  request scheduler started.
- `/` returns 200 and `/app` returns 410 when called without a session, which is expected.
- Verve's admin loads the redesigned Home and Reviews.
- Grace Store's live storefront traffic (app proxy: store, batch and product reviews) is served
  normally.
- No error lines appeared in the deployment log.
- The logs were polled for about 12 minutes after the switch: 0 error, exception or 5xx lines.
  Storefront traffic was served for `gracestoreofficial`, `purenutritiononline`, `qz1ykx-ak` and
  `verveonline`.
- No other merchant opened the admin during the session, so the redesign has not yet been seen
  under a non-Verve store. The first such visit is the remaining confirmation; watch the logs
  for `Authenticating admin request` from other shops.

## Rollback

| Problem | Action | Takes effect |
|---|---|---|
| Redesigned screens misbehave for merchants | `railway variables --service imagyn-reviews --set 'REDESIGN_SHOPS=verveonline.myshopify.com'`. This triggers a redeploy of the same commit, and every other store gets the legacy screens | about 2 minutes |
| Turn it off everywhere | `--set 'REDESIGN_SHOPS='` | about 2 minutes |
| Problem in the deployment itself | `railway redeploy` of the previous deployment (`68cf684f`) is not possible, because Railway removed it. Redeploy commit `566e8d3` instead, with the flag restored as above | one deploy |
| Admin API requests start failing | Dev Dashboard → IP allowlist → enforcement off | immediate |

Every failure path in the flag resolves to the legacy screen (`app/services/redesignFlag.server.ts`).

## Known issues (not blockers, unchanged by the rollout)

1. **Slow first click after a page load.** For roughly 4–10 seconds after a full page load, the
   first click inside the app can do nothing; a second click works. The app's JavaScript is about
   200 KB gzipped, so the delay is most likely App Bridge and `polaris-2.js` loading. This affects
   the legacy and redesigned screens equally.
2. **Coupons:** the "End this campaign?" dialog on a draft offers "Leave it running", which is
   odd wording for a draft. There is also no way to delete a draft.
3. **Stale code comment:** `app/services/redesignFlag.server.ts` says the flag is "still off for
   every store". Correct it in the next code change.
4. **Verve test data:** the test question on Brown Ceramic Plate is still published, and the
   ended "QA rollout test (delete)" coupon draft is still listed.
5. **Carried over from earlier releases:**
   - the theme-editor colour and size settings on the Product Reviews block are not applied (an
     owner decision is pending);
   - React 19 with Polaris React 13 is an unsupported combination;
   - the `polaris-2.js` CDN URL is not pinned (`docs/REDESIGN_ROLLOUT.md`).

## Still waiting on the owner (unchanged)

- The Verve product-stats backfill.
- A test email send.
- The theme-editor colour and size decision.
- Admin API token expiry is due on 1 January 2027 and needs its own pass.
