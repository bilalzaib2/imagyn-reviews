# Redesign rollout: what is verified, what is not

The admin is being rebuilt screen by screen behind a per-store flag. This records honestly
which claims about the rebuilt surfaces are backed by evidence and which are not, so that
turning the flag on for a real store is a decision made with the gaps in view.

Current state: **off for every store.** No merchant has seen any rebuilt screen.

## The flag

`REDESIGN_SHOPS`, an environment allow-list of shop domains, read once per request by
`app/services/redesignFlag.server.ts` and resolved in `app/routes/app.tsx`'s loader.

```
REDESIGN_SHOPS=""                                 off for everyone (the default)
REDESIGN_SHOPS="verveonline.myshopify.com"        on for that store only
REDESIGN_SHOPS="a.myshopify.com, b.myshopify.com" on for both
REDESIGN_SHOPS="*"                                on for everyone
```

It is an environment variable, not a database column, so turning a screen on for one store
needs no migration and turning it off again takes effect on the next request.

**Every failure path resolves to the legacy screen.** Unset, empty, malformed, a renamed route
id, a loader that stopped returning the field, a value that is not a boolean `true` — all of it
comes out false. `app/components/ui/useRedesignEnabled.test.ts` and
`app/services/redesignFlag.server.test.ts` pin that, including the serialization case where
`redesign` arrives as the string `"false"`, which a truthiness check would read as on.

## Risk 1 — React 19 with Polaris React 13 is unsupported

`@shopify/polaris@13.9.5` declares `react: ^18.0.0`. This app runs React 19, installed through
an npm `overrides` entry. Shopify does not test that combination, and the rebuilt screens
cannot run without React 19 — controlled Polaris **web** components depend on its
custom-element property handling.

So the app is relying on an unguaranteed combination for as long as both libraries are mounted,
which is until the end of the migration.

| Covered | How |
|---|---|
| Popover opens and lists its actions | `tools/preview/e2e/polaris-react.spec.ts`, real browser |
| Modal opens and closes on Escape | same |
| Controlled `TextField` accepts typing | same |
| No console errors on any screen | `tools/preview/e2e/screens.spec.ts` mounts all 50+ |

**Not covered:** every other Polaris React component, on every other screen, in states the
harness fixtures do not reach. Three interactions on one screen is the extent of the direct
evidence. The removal plan and the per-component replacement table are in
`docs/POLARIS_MIGRATION.md`; the honest summary is that this risk shrinks as screens are
rebuilt and does not go away until `@shopify/polaris` is uninstalled.

If a Polaris React component does misbehave, the response is to migrate that component's
screens ahead of their stage — not to pin React back, which the rebuilt screens cannot run on.

## Risk 2 — the embedded navigation has never run in an embedded admin

`app/components/ui/AppNav.tsx` renders `s-app-nav` with `s-link` children when the flag is on.
Nothing about it has been exercised in Shopify Admin.

What is verified:

- The markup is correct and every href carries the embedded-context query string
  (`app/components/ui/AppNav.test.tsx`).
- Exactly one item is marked `rel="home"`, and it is `/app`.
- The legacy `ui-nav-menu` rendering is unchanged.

What is **not** verified, and cannot be outside a real admin:

1. **That `s-app-nav` renders at all.** Shopify Admin draws the sidebar outside this app's
   iframe. The harness has no App Bridge, so the element is inert there.
2. **That `s-link` navigates without a full page reload.** This is the whole premise of dropping
   the click-interception workaround that `app.tsx` and `ui/topLevelNavigate.ts` carry today —
   and it rests on Shopify's documentation, not on anything observed in this app. The existing
   code records a case where a plain anchor click produced no second request at all.
3. **That `rel="home"` hides the item and routes the app name to it.**
4. **That the embedded query string survives an `s-link` navigation**, or whether App Bridge
   supplies the context itself and the appended string is redundant.
5. **Mobile.** Shopify renders app navigation differently at small sizes.

Until a real admin says otherwise, the rebuilt navigation is a plausible implementation of a
documented API, not a working feature.

## Risk 3 — Polaris web components now load for every merchant

`AppProvider` from `@shopify/shopify-app-react-router@4` renders the `polaris-2.js` script
unconditionally, for flagged and unflagged stores alike. Legacy screens use no `s-*` elements,
so nothing should change for them — but "should" is doing the work until it is seen in a real
admin. Polaris 2 also follows the merchant's admin theme, including dark mode, which no
app-owned stylesheet currently accounts for.

## Risk 4 — the harness is not the admin

`tools/preview` mounts real route components with real stylesheets against fixtures. It cannot
exercise loaders, actions, App Bridge, the save bar, session tokens or anything Shopify renders
outside the iframe. A screen that is green in the harness and green in the unit suite has still
never handled a real merchant's data.

This is why the per-store flag exists, and why the first store it is turned on for should be
the development store.

## Before the flag is turned on for any store

Each item needs a real embedded admin, which needs approval that has not been given.

1. Open the app in Shopify Admin with the flag on for one development store.
2. Confirm `s-app-nav` renders, and that all six items appear with Home behind the app name.
3. Click every item. Confirm each lands on the right screen, with the embedded session intact,
   and watch the network log for full document requests where a client transition was expected.
4. Repeat at mobile width.
5. Confirm an unflagged store still gets the four-item `ui-nav-menu`.
6. Walk the rebuilt screen: every action, both modals, a real toast, an error path.
7. Confirm legacy screens are visually unchanged now that `polaris-2.js` loads.
8. Check both admin themes, light and dark.

Only then is the flag a rollout tool rather than a way to ship something unobserved.

## Related

- `docs/POLARIS_MIGRATION.md` — the React 19 override and how it comes out
- `DESIGN.md` — the two-layer rule
- `app/services/redesignFlag.server.ts` — the flag itself
