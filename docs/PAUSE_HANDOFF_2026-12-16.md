# Imagyn Reviews — pause handoff (2026-12-16)

Development paused at the owner's request. Nothing is in progress: no running deploys, migrations, backfills or dev sessions.

## Production

| | Live | Rollback |
|---|---|---|
| Server (Railway, auto-deploys `main`) | deployment `68cf684f` = `main` `566e8d3` (superseded 2026-12-17 by `2e842497`, see `REDESIGN_ROLLOUT_HANDOVER_2026-12-17.md`) | Railway `ce75778e` (pre-editor), then `4152654c` / `ed39c497` |
| Theme extension | `imagyn-reviews-119` | `shopify app release --version imagyn-reviews-118 --allow-updates`, then 117 |
| Database | migration `20261212120000` (additive) is the latest | pre-migration dump `~/imagyn-backups/imagyn-prod-20261211T221817Z-pre-verification-evidence.dump` |

- `REDESIGN_SHOPS` = `verveonline.myshopify.com` only.
- Railway logs showed 0 errors after the last release.
- Release notes for 117–119: `docs/THEME_EXTENSION_RELEASE.md`.

## Git

- Branch `redesign/stage-1-foundations`, HEAD `566e8d3`, identical to `origin/main`. Nothing unpushed.
- Untracked and not ours to commit: `.github/`, `Brand Assets/`, `prototype/`, `skills-lock.json`, `docs/PRISMA_ADVISORIES_PLAN.md`. This handoff file is also untracked.

## Completed (most recent first)

1. **Product Reviews editor** (app 118/119, commits `374bc79`, `566e8d3`). Widgets → Product Reviews → Customize, with layout, density, header, customer photos, review cards, sorting and paging, and a live preview using the store's reviews, samples or an empty state. Settings are stored as flat keys on the store's `review-list` Widget row, with no migration; the defaults reproduce the previous look. Verified on Verve: save → storefront → reset.
2. **Customer photos:** grouped-product gallery, broken media dropped, poster tile for videos without a thumbnail, Show all, row or grid layouts, three sizes and three shapes.
3. **All ten widgets have a Customize entry point.**
4. **Storefront Q&A** (app 117, commit `6e2952c`): off by default and on for Verve only. "Store Reviews" was renamed "Reviews Summary", with installed blocks preserved.
5. **Verification-source backfill** (2026-12-12, approved): 71 reviews labelled (7 order-backed, 64 legacy-seeded). Row backup `~/imagyn-backups/verification-source-backfill-20261212-backup.json`; restore with `scripts/backfill-verification-source.mjs --restore <file>`.

Gates at the last release:
- 3,279 unit tests pass;
- 511 Playwright tests pass;
- typecheck and build are clean;
- lint is clean apart from the existing `prototype/` errors.

## Pending: owner decisions

- **Theme-editor colour and size settings:** the Product Reviews block's colour and size settings are still unapplied, because Brand Studio wins. Grace Store has a dormant black-star, 10px setting there. Decide whether to honour these settings or remove them from the block.
- **Verve test question:** Verve's test question ("QA test question from Imagyn…", Brown Ceramic Plate) is published. Hide it if unwanted.
- **Approvals still outstanding:**
  - the Verve product-stats backfill (`scripts/backfill-product-review-stats.mjs`, dry run first);
  - naming a consenting merchant for the redesign;
  - a real test email send.
- **Hand-verified reviews:** the 63 hand-verified reviews without order evidence are preserved by decision. Never reset them without approval.

## Pending: work not started

- **Premium by Default (brief §5A):** zero-configuration polish for the other nine widgets, with improved defaults for new installs only.
- **Missing Product Reviews features:**
  - separate desktop and mobile layout controls;
  - reviewer country;
  - product name on cards;
  - card background and spacing controls;
  - partial stars;
  - a dedicated photo-only filter setting;
  - review search.
- **Editor limitations:**
  - the Product Reviews preview frame is a fixed 620px;
  - the other editors still preview sample data only.
- **Theme-override detection:** the app can't detect active theme-editor overrides without `read_themes`, which deliberately wasn't added.
- **Real-admin quirk:** the Questions answer modal sometimes needs a second click (likely a hydration timing issue).
- **Shopify Dev Dashboard banner:** the "Allowed sources required" banner persists; raise it with Shopify partner support.
- **Judge.me parity is not claimed.**

## Rules to keep

- Treat `DATABASE_URL` as production. Every database write needs explicit approval and a safety checklist (CLAUDE.md).
- Deploying means pushing to `main`. Extension releases use `shopify app deploy --no-release` followed by `shopify app release`.
- Run `shopify app dev clean` after any dev session.
- Never click "Select Free" on billing during QA.
- Never touch imagyn.co.
- The storefront password may be used only for `imagyn-netaccess-test`.
