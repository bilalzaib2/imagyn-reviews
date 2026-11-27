# Production deployment checklist — admin redesign

For the first deploy that carries the rebuilt screens. Written 2026-11-25.

**Deploying this code does not show anyone the redesign.** `REDESIGN_SHOPS` is empty, so every
merchant keeps the screens they have today. That separation is the point: the deploy and the
rollout are two decisions, taken on different days, each reversible on its own.

---

## 1. What is being deployed

Twenty-one screens rebuilt on Polaris web components, each behind the per-store flag:

| Screen | Route | Rebuilt component |
|---|---|---|
| Dashboard | `app/routes/app._index.tsx` | `components/dashboard/DashboardScreen.tsx` |
| Reviews | `app/routes/app.reviews.tsx` | `components/reviews/ReviewsScreen.tsx` |
| Requests | `app/routes/app.requests.tsx` | `components/requests/RequestsScreen.tsx` |
| Questions | `app/routes/app.questions.tsx` | `components/questions/QuestionsScreen.tsx` |
| Analytics | `app/routes/app.analytics.tsx` | `components/analytics/AnalyticsScreen.tsx` |
| Widgets | `app/routes/app.widgets.tsx` | `components/widgets/WidgetsScreen.tsx` |
| Settings index | `app/routes/app.settings._index.tsx` | `components/settings/SettingsIndexScreen.tsx` |
| Products | `app/routes/app.products.tsx` | `components/products/ProductsScreen.tsx` |
| Import reviews | `app/routes/app.settings.import.tsx` | `components/settings/ImportScreen.tsx` |
| Publishing & moderation | `app/routes/app.settings.moderation.tsx` | `components/settings/ModerationScreen.tsx` |
| Request scheduling | `app/routes/app.settings.requests.tsx` | `components/settings/RequestSchedulingScreen.tsx` |
| Trust & certification | `app/routes/app.settings.trust.tsx` | `components/settings/TrustScreen.tsx` |
| Review rewards | `app/routes/app.settings.rewards.tsx` | `components/settings/RewardsScreen.tsx` |
| Product groups | `app/routes/app.settings.productGroups.tsx` | `components/settings/ProductGroupsScreen.tsx` |
| Referrals | `app/routes/app.settings.referrals.tsx` | `components/settings/ReferralsScreen.tsx` |
| Coupons | `app/routes/app.settings.coupons.tsx` | `components/settings/CouponsScreen.tsx` |
| Google, SEO & AI | `app/routes/app.settings.seo.tsx` | `components/settings/SeoScreen.tsx` |
| Brand & appearance | `app/routes/app.appearance.tsx` | `components/settings/AppearanceScreen.tsx` |
| Email templates | `app/routes/app.email-studio.tsx` | `components/email/EmailStudioScreen.tsx` |
| Review Carousel editor | `app/routes/app.widgets_.carousel.tsx` | `components/carousel/CarouselScreen.tsx` |

One new public resource route: `app/routes/widget-preview.carousel.tsx` — the carousel
editor's preview frame. Unauthenticated by design, like the existing `appearance-preview`:
it serves no data of its own and accepts messages only from the app's own origin.

**Two shared loaders gained fields**, both read-only and both served to the legacy screens
too: Products adds `coverage` (two indexed COUNTs, the same call the Dashboard makes); the
carousel editor's review query adds the product's `featuredImage`, `totalReviews` and
`averageRating`.

Plus the Stage 0 dependency upgrades already on this branch: React 19, Node 22 in the
Dockerfile, `@shopify/shopify-app-react-router` 4.

## 2. Before merging

- [ ] `npm test` — expect 2,881+ passing
- [ ] `npm run typecheck` — clean
- [ ] `npm run build` — succeeds
- [ ] `npx eslint app tools scripts playwright.config.ts` — clean
      (`npm run lint` also covers the untracked `prototype/`, which has 7 pre-existing errors)
- [ ] `npx playwright test` — expect 441+ passing
- [ ] `node scripts/copy-preview-assets.mjs` runs in the build — it now also copies
      `imagyn-component-skeleton.css` for the carousel preview frame
- [ ] Confirm `REDESIGN_SHOPS` is **unset or empty** in the Railway environment
- [ ] Confirm the branch is still 0 behind `main`

## 3. Deploy-affecting changes to be aware of

**Node 22 becomes required.** The Dockerfile moved from `node:20-alpine` to `node:22-alpine`
because the upgraded Shopify packages require it, and `engine-strict` would fail the build
otherwise. This takes effect on this deploy.

**Migrations run on boot.** `npm run docker-start` is `prisma migrate deploy && start`. This
branch adds no migrations, so it is a no-op — but confirm `prisma/migrations` is unchanged
against `main` before deploying, and treat any difference as a separate decision under
`DATABASE_SAFETY.md`.

**A theme-extension change is on this branch and does NOT ship with a Railway deploy.**
`extensions/imagyn-review-widgets/assets/review-carousel.js` now maps the dashboard's
`showProductName`/`showProductImage` onto the renderer. Without it, a carousel block nobody
touched in the Theme Editor never rendered its product row, and the dashboard's switch for it
did nothing. It reaches storefronts only through `shopify app deploy` + `release`, which is a
separate approval. It changes what shoppers see (the product row appears on default blocks),
so release it deliberately, not as a side effect. Until it is released, the rebuilt carousel
editor's preview shows the product row the live widget does not.
The full release notes, including the video-thumbnail fix and the release and rollback
steps, are in `docs/THEME_EXTENSION_RELEASE.md`.

**`polaris-2.js` already loads for every merchant**, flagged or not, because `AppProvider`
renders it unconditionally. That is true of production today, not something this deploy
changes. The CDN URL is unpinned — see Risk 3 in `REDESIGN_ROLLOUT.md`.

## 4. After deploying, before touching the flag

- [ ] Railway deployment green; `app.imagyn.co` returns 200
- [ ] `[reviewRequestScheduler] started — sweeping every 5 minutes` in the deploy logs
- [ ] Open the embedded app on a real store and confirm it looks **unchanged** — this is the
      most important check. A flag that is off must be invisible.
- [ ] Walk the legacy screens: Dashboard, Reviews, Requests, Widgets, Analytics, Settings
- [ ] Confirm a webhook is processed (`fulfillments/create` in the Dev Dashboard logs)
- [ ] Confirm Admin API requests still arrive from the allowlisted static IPs and return OK

## 5. Shopify IP allowlist — do not disturb

Enforcement is **on**, IP-only, allowing `152.55.177.181/32`, `152.55.177.193/32` and
`162.220.232.252/32`. See `docs/SHOPIFY_IP_ALLOWLIST_AUDIT.md`.

- [ ] A deploy does **not** change the egress IPs — static outbound IPs are a service setting,
      not a build artefact. Confirm after deploying that the Dev Dashboard logs still show
      requests from one of the three.
- [ ] **Do not move the Railway region.** The addresses are tied to US West, and Railway
      requires disabling static IPs to change region — which would silently break every
      merchant.

## 6. Turning the flag on — a separate decision

```
REDESIGN_SHOPS="verveonline.myshopify.com"     the development store, first
REDESIGN_SHOPS="a.myshopify.com, b.myshopify.com"
REDESIGN_SHOPS="*"                             everyone — not before the above
```

Every failure path resolves to the legacy screen, including the serialized `"false"` case.
Changing it takes effect on the next request; no deploy, no migration.

For the dev store first, then walk the pre-rollout checklist in `REDESIGN_ROLLOUT.md` —
particularly the items that have never been verified outside a browser harness:

- [ ] `s-app-nav` renders at all, with all six items and Home behind the app name
- [ ] `s-link` navigates without a full document request
- [ ] The embedded session survives each navigation
- [ ] Mobile width
- [ ] Both admin themes, light and dark
- [ ] A real toast appears (the harness has no App Bridge, so every toast there is the
      inline-banner fallback)

## 7. Rollback

| Problem | Action | Cost |
|---|---|---|
| A rebuilt screen misbehaves for a merchant | Remove the shop from `REDESIGN_SHOPS` | Next request. No deploy. |
| Something in the deploy itself | Redeploy the previous Railway deployment | One deploy cycle |
| Admin API requests start failing | Dev Dashboard → IP allowlist → enforcement off → Save | Immediate |

The flag is the rollback for anything the redesign causes. Reach for a redeploy only when the
problem is not a rebuilt screen.

## 8. Known risks carried into this deploy

Full detail in `REDESIGN_ROLLOUT.md`. In short: React 19 with Polaris React 13 is an
unsupported combination held together by an npm override; the embedded navigation has never
run in a real admin; the Polaris build does not match its own types and its CDN URL is not
pinned; and the harness is not the admin.

## 9. Not covered by this checklist

Admin API token expiry is still **off**, a separate Shopify requirement due **1 January 2027**.
It is on the same Dev Dashboard settings page as the IP allowlist and needs its own pass.
