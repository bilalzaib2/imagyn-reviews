# Admin redesign — handoff at the Stage 3 checkpoint

Written 2026-11-14, when the project paused to work on the main IMAGYN website.

Stages 0 to 3 are complete and committed locally. Nothing has been pushed, deployed, migrated
or released, and **no merchant has seen any rebuilt screen** — the flag is off for every store.

Companion documents, all still current:

| Document | What it holds |
|---|---|
| `~/.claude/plans/inherited-rolling-tome.md` | The approved campaign plan, Stages 0–8, and the authorization boundary |
| `docs/REDESIGN_ROLLOUT.md` | What is verified and what is not, the five risks, and the pre-rollout checklist |
| `docs/POLARIS_MIGRATION.md` | The React 19 / Polaris 13 override and how it comes out |
| `DESIGN.md` | The two-layer rule: Polaris owns controls, the app owns its own surfaces |

---

## 1. Where the work is

Branch **`redesign/stage-1-foundations`**, local only. It has **no upstream** and has never been
pushed. It is 5 commits ahead of `main` and 0 behind.

```
28aeb07  feat(redesign): rebuild the Requests workspace on Polaris web components   Stage 3
3a2e2dc  feat(redesign): rebuild the Reviews workspace on Polaris web components    Stage 2
91e5851  test(redesign): pin the flag's fail-closed behaviour, and record what is unverified
0ba3ad4  feat(redesign): Polaris web-component adapters, s-app-nav, Questions pilot Stage 1
82fe8f8  chore(redesign): Stage 0 foundations and the approved design tokens        Stage 0
c9192e3  fix: back navigation and customer search in Reviews and Send Request       (on main)
```

Each commit message carries the reasoning for its stage. They are worth reading before
changing anything in the area they cover.

### Left uncommitted on purpose

Four untracked paths, none of them part of Stages 0–3:

| Path | Why it is not committed |
|---|---|
| `.github/` | A CI workflow. Committing it changes what runs on every future push, which is a release decision, not a Stage 3 one. **Decide this deliberately before the first push** — see §7. |
| `Brand Assets/` | Source logo artwork, hundreds of binaries. Needs its own decision about whether this repository is where they live. |
| `prototype/` | The Phase 1.4 prototype and the Store Medals concept study (`prototype/concepts/store-medals/`). Both are research. Medals is explicitly a visual exploration of a removed feature and must not be wired to anything. |
| `skills-lock.json` | Local tooling, unrelated to the app. |

All four are preserved in the working tree. `.env` and `test-results/` are gitignored; no
secrets or generated screenshots are tracked.

---

## 2. What each stage delivered

### Stage 0 — foundations (`82fe8f8`)

React 18 → 19, `@shopify/shopify-app-react-router` 1.2 → 4, Polaris types → 2, Node 20 → 22 in
the Dockerfile. Playwright plus a fixture-driven preview harness (`tools/preview`). Action
contract tests for Reviews, Questions and Products. A dev-migrate guard so `shopify app dev`
cannot run `prisma migrate deploy` against a non-local database.

### Stage 1 — shell and system (`0ba3ad4`, `91e5851`)

The approved palette in `app/styles/design-system.css`. Polaris web-component adapters
(`appBridge.ts`, `useOverlay.ts`, `toast.ts`). `s-app-nav` behind the flag. Customer Questions
as the pilot screen. Showcase artwork for all ten widgets in
`app/components/widgets/artwork/`. Flag fail-closed tests.

### Stage 2 — Reviews workspace (`3a2e2dc`)

Full-width queue, status tabs with live counts, a filters popover of native controls, a bulk
bar that replaces the results row in place, and a detail panel that docks above 1200px and
becomes a drawer below it. Column shedding down to 390px. A media lightbox. AI reply with voice
selection. A new `feature` / `unfeature` intent routed to the `updateReview` the Edit Review
form already used.

### Stage 3 — Requests workspace (`28aeb07`)

The same shape as Reviews, deliberately. Filters moved into the URL. Lifecycle timeline, five
per-request actions, edit and reschedule forms. The send flow covers all four real sources, and
its order picker is a list rather than a table because six columns do not fit the modal Polaris
draws. CSV import reports every outcome and names the offending rows.

---

## 3. The feature flag

`REDESIGN_SHOPS`, an environment allow-list of shop domains, read by
`app/services/redesignFlag.server.ts`, resolved once per request in `app/routes/app.tsx`'s
loader, and read by screens through `app/components/ui/useRedesignEnabled.ts`.

```
REDESIGN_SHOPS=""                                 off for everyone (the current value)
REDESIGN_SHOPS="verveonline.myshopify.com"        on for that store only
REDESIGN_SHOPS="a.myshopify.com, b.myshopify.com" on for both
REDESIGN_SHOPS="*"                                on for everyone
```

**Every failure path resolves to the legacy screen.** Unset, empty, malformed, a renamed route
id, a loader that stopped returning the field, or a value that is not a boolean `true` — all of
it comes out false, including the serialization case where `redesign` arrives as the string
`"false"`, which a truthiness check would read as on.

Three routes dispatch on it, each rendering one of two screens from one shared loader and
action:

| Route | Flag on | Flag off |
|---|---|---|
| `app/routes/app.reviews.tsx` | `components/reviews/ReviewsScreen.tsx` | `LegacyReviewsPage` |
| `app/routes/app.requests.tsx` | `components/requests/RequestsScreen.tsx` | `LegacyRequestsPage` |
| `app/routes/app.questions.tsx` | `components/questions/QuestionsScreen.tsx` | `LegacyQuestionsPage` |

Because the loader and action are shared, the server cannot tell which screen a request came
from. `app/routes/redesignDispatch.test.ts` compares what the two renderings of each route
submit — intents and field names — and fails if they drift. A deliberate difference has to be
declared there as a `droppedIntents` or `addedIntents` entry with a written reason.

**Turning the flag on for any store is a gated action.** It is not authorized, and
`docs/REDESIGN_ROLLOUT.md` has the checklist that must be walked in a real admin first.

---

## 4. Test results at the checkpoint

All green on `28aeb07`:

| Check | Command | Result |
|---|---|---|
| Unit and contract | `npm test` | 2,585 passed, 130 files |
| Browser | `npm run test:browser` | 104 passed |
| Types | `npm run typecheck` | clean |
| Build | `npm run build` | succeeds |
| Lint (app code) | `npx eslint app tools scripts playwright.config.ts` | clean |

Accessibility: axe reports nothing serious or critical on the Reviews queue and detail panel,
the Requests queue and detail panel, the send modal, and both error states. No horizontal page
scroll at 1440, 1200, 1040, 768 or 390px.

**One caveat.** `npm run lint` reports 7 unused-variable errors in `prototype/prototype.js`.
They are pre-existing, in untracked research code, and unrelated to the app. The app-code lint
command in the table above is the one that matters.

### How to run the browser suite

```bash
npx playwright test                     # everything
npx playwright test requests-workspace  # one spec
```

It starts `tools/preview` on localhost itself. The harness mounts real route components against
fixtures with no App Bridge and no server, so it cannot exercise loaders, actions, the save bar
or session tokens.

---

## 5. Risks still open

The full account is in `docs/REDESIGN_ROLLOUT.md`. In short:

1. **React 19 with Polaris React 13 is unsupported.** `@shopify/polaris@13.9.5` declares React
   18; the app runs 19 through an npm `overrides` entry, because the rebuilt screens cannot run
   without it. The risk shrinks as screens are rebuilt and ends when `@shopify/polaris` is
   uninstalled. Direct evidence is three interactions on one screen.
2. **The embedded navigation has never run in an embedded admin.** `s-app-nav` is a plausible
   implementation of a documented API, not an observed working feature. Whether `s-link`
   navigates without a full reload — the premise for dropping the existing click-interception
   workaround — rests on Shopify's documentation alone.
3. **The Polaris build does not match its own types, and the CDN is unpinned.** Named slots are
   typed as props and then omitted; most of them do not exist in the shipped build; `s-menu`
   renders only `s-button` children and never reaches the accessibility tree without the
   `commandFor` invoker API; and a prop whose name is also a known HTML attribute, such as
   `size`, is written as an attribute by React 19 and ignored by the element. Behaviour visibly
   changed between two readings in one session. Pinning `polaris-2.0.js` is probably right and
   is a deploy-affecting decision, so it was recorded rather than taken.
4. **`polaris-2.js` now loads for every merchant**, flagged or not, and follows the admin's
   dark theme, which no app-owned stylesheet accounts for.
5. **The harness is not the admin.** Green locally still means never having handled a real
   merchant's data.

---

## 6. Unresolved gaps

Things a reader might expect to find and will not:

| Gap | Where it stands |
|---|---|
| Requests summary strip (scheduled / sent / completed / failed counts) | Not built. The loader returns one `totalCount` for the filtered set; real counts need a new query. Four numbers the app cannot stand behind are worse than none. |
| Filter the Reviews queue *by* product | Not built. The filter is a free-text match, not a product picker. New work, not new wiring. |
| Bulk-featuring reviews | Not built. `feature` / `unfeature` are single-review intents. |
| Per-row action menu on Requests | Deliberately absent. Every action is in the detail panel; `s-menu` cannot be trusted with a required action and five buttons per row is unworkable. The common case — resending failed requests — is served by the bulk bar. |
| Address-bar behaviour of the URL filters | Untestable here. The harness runs a memory router, so `page.url()` never changes. On the embedded-QA checklist. |
| Interactive widget previews (`PreviewFrame`) | Stage 4 work. Showcase artwork exists; the live preview does not. |
| `.github/workflows/ci.yml` | Written, untracked, never run. |

---

## 7. Resuming at Stage 4

Stage 4 is **Widgets and Brand**: the gallery with honest install status, the two in-app editors
(Product Reviews and Review Carousel), the Brand studio, and one `PreviewFrame` implementation
replacing the three separate preview implementations that exist today.

Before writing any of it:

1. **Re-read the authorization boundary** in the plan. Nothing outside local work on this
   branch is approved. Pushes, staging, Shopify deploys, Railway changes, migrations, flag
   changes and Partner Dashboard work each need their own explicit approval, asked for one at a
   time.
2. **Check the branch is still where this document says it is**: `git log --oneline -5` should
   start at `28aeb07`, and `git status` should show only the four untracked paths in §1.
3. **Run the full suite before changing anything**, so a later failure is attributable. The
   five commands are in §4.
4. **Start Stage 4 by auditing**, as Stages 2 and 3 did: read `app.widgets.tsx`,
   `app.widgets_.carousel.tsx`, `app.appearance.tsx`, `widget.server.ts`,
   `appearance.server.ts`, `themeExtensionStatus.shared.ts` and `appearance-preview.tsx`, and
   write down every intent, permission and merchant workflow before touching a line.
5. **Write the action-contract test first**, before the screen. The Requests one caught a live
   defect during Stage 3 that no amount of reading would have found: `bulkSend` and `bulkCancel`
   read their ids with `getAll`, and a screen joining them into one comma-separated string
   would have reported success and cancelled nothing.
6. **Add the route to `redesignDispatch.test.ts`'s `FLAGGED` list** as soon as it dispatches,
   and confirm the guard is not vacuous — print the extracted intents and field names and check
   both sides are non-empty. It has silently compared nothing twice.
7. **Look at screenshots, not just test results.** Stage 3 shipped a CSV report inside a dialog
   that closed itself on success. All three tests passed, catching the text in the gap before it
   closed. The screenshot is what caught it.

### Things that will bite, learned the hard way

- `s-menu` is unusable for anything a merchant needs. Use direct controls; an `s-button` with
  `href` is a real `<a role="link">`.
- Page and modal actions go in app-owned rows holding Polaris buttons, because `s-page`,
  `s-section` and `s-modal` render only a default slot in this build.
- Column widths on `Table` are CSS widths on a `<th>` under `table-layout: fixed`. A grid
  function such as `minmax()` is silently dropped and every column ends up the same width.
- Before trusting a Polaris prop, read the rendered element. The types describe a component this
  build is not.
- Run `shopify app dev clean --store=verveonline.myshopify.com` after any dev session, per
  `CLAUDE.md`.

### Do not

Restore Store Medals in any form. It is a removed feature; `prototype/concepts/store-medals/`
is a visual study only, and nothing there may become a route, a setting, a theme block or a
database behaviour without a separate decision.
