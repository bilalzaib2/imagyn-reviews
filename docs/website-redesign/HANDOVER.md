# Public website redesign: handover at the review checkpoint

Written 2026-11-27. Covers both public sites. **Nothing has been committed, pushed, merged or
deployed**, and no database, environment variable, Railway or Vercel setting was touched.

Companion: `COMPETITOR_RESEARCH.md` (Judge.me study and the feature gap table),
`screenshots/` (the rendered result) and `research-screenshots/` (references and the "before").

## 1. Where the work is

| Site | Repository | Worktree | Branch | Hosting |
|---|---|---|---|---|
| app.imagyn.co | `bilalzaib2/imagyn-reviews` | `~/Code/imagyn-reviews-websites` | `redesign/public-websites` (at `a273891`) | Railway, the `_index` route of the app |
| reviews.imagyn.co | `bilalzaib2/imagyn-website`, a **separate repository** | `~/Code/imagyn-website-redesign` | `redesign/public-websites` (from `main` at `17b377f`) | Vercel, Next.js 16 |

The marketing site does not live in the app repository. Its checkout at `~/Code/imagyn-website`
was on `main`, so a second worktree was created beside it rather than working there. That added
one local branch and nothing else. `~/Code/imagyn-reviews` (the release session) was read, never
written. imagyn.co, the agency site, is a third property and was not touched.

## 2. Preview

```bash
# reviews.imagyn.co
cd ~/Code/imagyn-website-redesign && npm run dev -- -p 3210
#   http://localhost:3210/              homepage
#   http://localhost:3210/#playground   widget playground
#   http://localhost:3210/widgets       gallery (re-skinned, not yet rebuilt)

# app.imagyn.co entry page, through the app's own design-review harness
cd ~/Code/imagyn-reviews-websites && npx vite --config tools/preview/vite.config.ts --port 5199
#   http://localhost:5199/?screen=entry
```

The harness is used for the entry page because the real route needs a Shopify session and a
database; no production credentials were used. Two things differ from production there and are
not defects: the logo and the Geist font are served from the app's `public/`, which the harness
does not mount.

## 3. Creative direction

**Paper and forest.** The redesigned app is the source: warm paper `#F6F5F2`, white surfaces,
ink `#1E1F1C`, one forest `#1F3A34`, the mint artwork palette, Geist Sans and Geist Mono.

- **Type does the work.** Display at weight 500 with tight tracking, never bold. Section labels
  are a mono index line (`02 — Widgets`), not pills and not uppercase.
- **Green is rare.** Forest carries whole sections (the AI band, the Pro plan, the footer). The
  primary button is ink, as in the app. Mint appears only in artwork and on forest.
- **Hairlines, not boxes.** Sections are separated by rules and rhythm. Cards are used where
  something is genuinely an object (a plan, a widget, a demonstration).
- **Show the product.** Every demonstration is the real storefront widget, painted by the
  theme extension's own stylesheets. Product and customer imagery is drawn, following the
  app's rule that media is "vector still-lifes, never raster".
- **Honest by construction.** No merchant counts, logos, testimonials, awards or
  certifications. The only figures are properties of the product. Every demonstration is
  labelled as sample data.
- **Motion explains.** The hero plays one review's life; the lifecycle tabs advance with a
  visible timer and stop when the visitor chooses; highlights draw as the AI summary forms.
  All of it holds still under `prefers-reduced-motion`.

## 4. Sitemap

Existing URLs are all preserved. **Bold** is new at this checkpoint; *italic* is planned.

```
/                                   Homepage                                  rebuilt
/features                           Product overview                          re-skinned
  /features/photo-video-reviews, /features/review-moderation
/review-requests  /ai  /ai/[topic]  /analytics  /rewards  /brand-studio
/trust  /public-review-site  /integrations
/widgets                            Widget gallery                            re-skinned
  /widgets/product-reviews, rating-badge, collection-rating-badges,
  review-carousel, video-reviews-carousel, store-reviews
  **/widgets/floating-reviews, product-ai-summary, store-ai-summary, trust-badge**
  */widgets/playground*             the full playground, every widget
/solutions  /solutions/[new-stores | growing-stores | switching-platforms]
  */solutions/fashion, beauty, home, wellness, electronics*   industry storefronts
/import  /import/[source]  /migrate  /migrate/[source]
/compare  /compare/[judge-me | loox | stamped]  /why-imagyn
/pricing
/resources  /docs  /guides  /guides/[guide]  /faq  /support  /about  /contact
/privacy  /terms
/discover  /reviews  /products  /stores  /search  /product/[slug]  /store/[slug]  /review/[id]
```

**Navigation.** Product, Widgets, Solutions, Pricing, Resources, then Log in and Install on
Shopify. Four mega menus of three columns and one promoted panel. Widgets is a top-level
destination listing all ten blocks by where they sit. The footer is a six-column index.

**Audit findings.**

- The old menu held ten product links and four more top-level links; Widgets was one line in a
  dropdown and four of the ten widgets had no page. Fixed.
- `/import/[source]` and `/migrate/[source]` overlap heavily. Proposed: keep `/migrate/*` as the
  guide and fold `/import/*` into it with redirects.
- `/why-imagyn`, `/about` and `/compare` say similar things. Proposed: one "Why" page.
- `/migrate/rivyo` exists although the app has no Rivyo importer. It is not linked from the new
  navigation; decide whether to keep it.
- "Discover" (the shopper side) moved from first in the header to the Resources menu and the
  footer. See decisions.

## 5. Design system mapping

| App (`app/styles/design-system.css`) | Website (`src/app/globals.css`) |
|---|---|
| `--color-background/surface/text/text-muted/border` | `background`, `surface`, `foreground`, `muted-foreground`, `border` |
| `--color-brand`, `-strong`, `-soft`, `-border` | `brand`, `brand-strong`, `brand-soft`, `brand-border` |
| `--art-*` (nine values) | `art-*`, identical |
| `--color-star`, `--color-star-on-forest` | `star`, `star-on-forest` |
| Geist Sans, Geist Mono (self-hosted) | The same `geist` package through `next/font` |
| Ink primary button | `Button` primary; `mint` variant on forest |
| Widget showcase artwork | Copied verbatim into `src/components/artwork/` |
| Theme extension CSS | Copied into `src/widget-demo/storefront.generated.css` |

The old token names (`lime`, `sage`, `forest`, `accent`) were **re-pointed, not renamed**, so
all forty existing pages took the new palette, type, header and footer without being edited.
They are re-skinned, not redesigned.

| Existing component | Decision |
|---|---|
| `Header`, `Footer`, `page.tsx` | Replaced |
| `Button`, `Section`, `Eyebrow`, `SectionHeading`, `ClosingCTA`, `Logo` | Kept, restyled in place, API unchanged |
| `Container`, `Reveal`, `MotionProvider`, `JsonLd`, `lib/seo`, `lib/motion` | Kept as is |
| `components/visuals/*` (hand-drawn widget mock-ups) | Still used by secondary pages; to be replaced by `widget-demo` as each page is rebuilt |

## 6. What was built

**Homepage** (`src/components/home/`): hero with the animated review lifecycle; a four-fact
ledger; the lifecycle in four tabs (request email, moderation queue with a typed AI reply, a
storefront with the widgets annotated, the trust badge and its four checks); the ten-widget
gallery; the playground; photo and video; the AI band; switching; pricing; FAQ with `FAQPage`
structured data; the closing call to action.

**Widget engine** (`src/widget-demo/`): `appearance.ts` is a port of Brand Studio's token model
and of `imagyn-appearance.js`; `widgets.tsx` renders the storefront's real markup and class
names; `storefronts.ts` holds five sample stores; `StorefrontPreview.tsx` is a product page with
the widgets placed. `scripts/sync-from-app.mjs` refreshes the copied CSS and artwork.

**Playground.** Storefront (five industries, one dark), the five real themes, the four real
widget styles, star colour with Brand Studio's 3:1 legibility warning, corner radius 0 to 24px,
text size 90 to 115%, review separator, desktop and phone. Verified by driving the controls and
reading the resulting `--imagyn-*` variables.

**Not offered because the product does not have them:** a photo visibility switch, a font
picker (the token exists, the control does not), per-widget layout switching.

**app.imagyn.co** (`app/routes/_index/`): a top bar linking to the website; the same heading,
copy and sign-in form; two routes out (App Store, website); four of the app's own widget
illustrations in place of the three-box diagram; page title, description and canonical. The
loader, the redirect rule, the form's `method`, `action` and field name are unchanged, and the
twelve class names `auth.login` borrows from this stylesheet still exist.

## 7. Results

| Check | Result |
|---|---|
| App: `npm test` | 2,946 passed, 137 files |
| App: `npm run typecheck`, `eslint` on changed files, `npm run build` | Clean, clean, succeeds |
| App: `playwright test screens foundations` | 4 passed, including the new `entry` screen |
| Site: `tsc --noEmit`, `npm run lint`, `npm run build` | Clean, clean, 71 pages generated |
| Homepage links | 51 internal links, all 200; both anchors resolve |
| axe, homepage at 1440 and 390, entry page | 0 violations |
| Horizontal overflow at 1440, 820, 390 | None |
| Reduced motion | Hero settled, no running animations, tabs do not advance |
| Mega menu keyboard | Enter opens, Tab enters the panel, Escape closes and restores focus |

`prisma generate` was run once in the app worktree so the typecheck could resolve the client.
It reads the schema file only and does not connect to a database; the worktree has no `.env`.

## 8. Product accuracy corrections made along the way

- **Store Medals** is a removed feature. The site claimed "earned achievement medals" on the
  Store Reviews widget. Removed.
- The widget list had six of ten widgets and the gallery said "five". Now ten.
- "Multiple email templates" and "Advanced analytics" are not presented as Pro benefits on the
  new homepage (the first conflicts with the gap matrix, the second is marked coming soon).
- The existing `/pricing` page still lists them. See remaining work.

## 9. Remaining work

1. Rebuild the secondary pages on the new system, in this order: `/widgets` and the ten widget
   pages (large live preview, storefront context, options, desktop and phone), `/pricing`
   (categorised table), `/features` and the feature pages on the accordion-plus-demonstration
   pattern, `/migrate/*` and `/compare/*`, `/solutions/*`, then resources and legal.
2. `/widgets/playground` as its own page, with every widget rather than the product page set.
   The Review Carousel, Video Carousel, Floating Reviews and Store Reviews stylesheets are not
   yet in the sync list.
3. Industry storefront pages from the five sample stores.
4. Reconcile `/pricing` copy with `plans.ts`.
5. Pre-existing defects seen and left alone: a duplicate React key ("Customer name") in an old
   visual on `/widgets` and `/features`; an `aria-label` on a non-labelable element in the same
   visuals. Both disappear when those visuals are replaced.
6. The Open Graph image was re-coloured but not redesigned.
7. A true 390px read of Judge.me, if wanted, needs a manual pass.
8. The `imagyn-web-design` skill became available late in this session and was not consulted.
   Worth a pass against it before the secondary pages are built.

## 10. Decisions needed

1. **Direction.** Approve the homepage and entry page, or redirect, before secondary pages.
2. **Logo.** The site now uses the single-colour lockup from `Brand Assets/APP LOGOS/SVG`
   (`imagyn_app_logo_black.svg`, `imagyn_app_logo_whitefull.svg`), matching the app's emblem.
   The green-dot lockup is still in `public/`. Confirm or revert in `Logo.tsx`.
3. **Headline.** "Reviews that feel like your store." Site tagline and meta description are
   unchanged.
4. **Discover in the header.** Moved to Resources and the footer. Say if it should return.
5. **Deleted files.** `SystemPreview.tsx` and `system-preview.module.css` were removed from the
   app's `_index` route because nothing else used them.
6. **The `entry` harness screen** adds one line to `tools/preview/main.tsx`, which puts the
   entry page under the existing "every screen renders" browser test.
7. **A new dependency** on the site: `geist` (the font package the app already uses).
8. **Reference screenshots** of other companies' sites are in `research-screenshots/`. They are
   untracked. Decide whether they belong in the repository at all before committing.
9. **Commit shape.** Two repositories, so two commits or two pull requests.

## 11. Production readiness pass — status when usage ran out (session 2)

Done:
- Verified repos. App `main` = `origin/main` = `cc02492` (app session shipped). The app redesign
  worktree was fast-forwarded onto `cc02492`; no file overlap, uncommitted changes intact.
- Marketing `main` has one unpushed commit (`17b377f`, 7-day trial). Live reviews.imagyn.co still
  says **14-day trial**; the app grants 7. Deploying fixes a live inaccuracy.
- Design skill `imagyn-reviews-web-design` written to
  `~/Code/imagyn-website-redesign/.claude/skills/` (SKILL.md plus one reference file).

Not started: secondary page rebuilds, accuracy audit of secondary pages, harness logo/font fix,
SEO/performance audit, full QA rerun, integration and deployment plan, final report.
Nothing has been committed, pushed or deployed.

## 12. Session 3 — completion pass (2026-11-27), progress log

Done locally, verified:
- Marketing: every secondary page rebuilt on `src/components/page/kit.tsx`; all ten widgets have
  live pages (`WidgetLab`, real storefront CSS, real Theme Editor settings from each block's
  schema); pricing rebuilt from verified entitlements with one source (`src/lib/plans.ts`);
  comparisons re-read from competitors' App Store listings 2026-11-27; docs corrected; 28 dead
  components and the `motion` dependency removed.
- Accuracy fixes: rewards no longer claim rating conditions (removed for compliance); trust
  pillars named as the app names them; "multiple email templates", "advanced analytics",
  "community support", "iframe" claims removed; Loox data (old: no free plan, $14.99 tier) and
  Stamped data refreshed; docs no longer say "three widgets" or that automation is "activating".
- Entry page: harness serves `/assets/` and `/fonts/` (logo and Geist render); new browser test
  `tools/preview/e2e/entry.spec.ts`; redirect, login and invalid-domain flows verified against a
  locally built server (throwaway env, unreachable DB) and matched to production behaviour.
- QA: 66 pages x 3 widths crawled, no overflow, one h1 each, no broken internal links; axe clean
  except storefront-widget muted text at 4.48:1 on off-white (theme extension CSS, flagged).
  App: typecheck, 2,996 unit tests, 466 browser tests, build. Site: tsc, lint, build (71 pages).

Next: commit both branches, push branch previews, verify, then promote (see §13 when written).

## 13. Release record

Rollback targets, recorded before release (2026-11-27):

| Site | Platform | Known-good production | Commit |
|---|---|---|---|
| reviews.imagyn.co | Vercel project `imagyn-website` (team `imagyn`), git-connected to `main` | `dpl_J7shf9nYSczKaZr6TV8qvQ4G74AK` (imagyn-website-gnwe43mvs-imagyn.vercel.app) | `6ba0538` |
| app.imagyn.co | Railway project `exemplary-clarity`, service `imagyn-reviews`, deploys on push to `main` | `a2f7ee28-162b-4367-902a-bdf329d29e88` | `ea136aa` |

Release commits: marketing `7e70d10` + `558ea3a` (on top of the previously unpushed `17b377f`);
app `1ad75e1` merged with `origin/main` as `aef81a2`. Both pushes are fast-forwards of `main`.

Rollback:
- Vercel: `vercel rollback dpl_J7shf9nYSczKaZr6TV8qvQ4G74AK --scope imagyn` (instant alias
  swap, no rebuild), or promote it from the Vercel dashboard. Then revert the merge on `main`
  with `git revert` so the next push does not redeploy the redesign.
- Railway: redeploy `a2f7ee28-…` from the dashboard (Deployments, ⋯, Redeploy), or
  `git revert 1ad75e1` on `main` and push. The release adds no migration, environment variable
  or schema change, so rolling back the code is the whole rollback.

### Released 2026-11-27

| Site | New production deployment | Commit on `main` | Verified |
|---|---|---|---|
| reviews.imagyn.co | Vercel `dpl_APu3wa2xX5MJFvfh3CbnGQK9jFVt` (imagyn-website-i67ds1y3o) | `558ea3a` | Preview `imagyn-website-ijjr9h8u8` checked first (all key pages 200, 7-day only). Live: 66 pages x 3 widths, no overflow, one h1 each, 0 broken internal links, playground controls drive the real `--imagyn-*` variables, imagyn.co untouched. |
| app.imagyn.co | Railway `b64ca3cf-20ad-46e5-9d68-b998c0659636` | `f0d9371` | "No pending migrations to apply", clean start. `/` new page and canonical; `?shop`, `?host`, `?embedded=1`, `?id_token` redirect to `/app`; invalid and empty domains show their messages; a valid domain hands off to Shopify OAuth; `/app` without a session 410 (as before); logo and Geist 200. |

Known after release (not regressions):
- Storefront widgets' muted counts measure 4.48:1 on off-white storefront backgrounds (theme
  extension CSS, opacity 0.6). Worth raising to 0.65 in the extension; not changed here.
- Two Discover product images 404 on Shopify's CDN (merchant data); the site falls back.
- The Shopify App Store listing understates Free (lists automatic requests and photo reviews as
  Pro) and tags Q&A. Edit in the Partner Dashboard.
- Analytics "conversion insights" are intended as Pro but `canUseAnalytics` is true on Free;
  the site describes analytics without a plan split.
- Neither site loads analytics or a consent tool, before or after this release.
