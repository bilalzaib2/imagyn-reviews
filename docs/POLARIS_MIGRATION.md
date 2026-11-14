# Polaris migration and the React 19 override

How this app gets off Polaris React 13, and what the temporary npm override in `package.json`
is holding together until it does.

## The override, and why it is temporary

```json
"overrides": {
  "@shopify/polaris": { "react": "$react", "react-dom": "$react-dom" }
}
```

`@shopify/polaris@13.9.5` declares `react: ^18.0.0` as a peer dependency. This app runs React
19. Without the override, `npm install` refuses; with it, npm installs Polaris React against a
version its author has not tested it on.

**This is unsupported, not supported-with-a-flag.** Shopify's own migration guide says the
opposite direction is required — "If the app renders Polaris web components through React,
upgrade to React 19 before migrating controlled fields. React 18 doesn't provide the
custom-element property and event behavior that controlled Polaris web components rely on." So
React 19 is mandatory for the new components and unvalidated for the old ones, and for as long
as both are mounted the app is relying on a combination nobody guarantees.

The override is not a decision to stay. It is what makes the migration possible to do screen by
screen instead of in one release.

## Why not pin React 18 and migrate later

Controlled Polaris web components need React 19's custom-element handling. On React 18 a
`value` set on `s-text-field` or `s-select` is passed as an attribute rather than a property,
so controlled fields silently stop tracking state. Staying on 18 would mean every rebuilt
screen had to use uncontrolled fields and read values out of the DOM — which is a worse
codebase than the one being replaced, built to accommodate a dependency that is leaving.

## What is tested rather than assumed

`tools/preview/e2e/polaris-react.spec.ts` drives the Polaris React surfaces most likely to
break on React 19, in a real browser, against the real screens:

| Check | Why this one |
|---|---|
| Popover opens and lists its actions | Polaris's overlays lean on portals and transition internals, the parts most coupled to React's version |
| Modal opens and closes on Escape | Same, plus focus management |
| `TextField` accepts typing | Controlled-input behaviour, where React 19's changes land |

`tools/preview/e2e/screens.spec.ts` mounts **every** harness screen and fails on any console
error. React reports removed-API use, invalid nesting and hydration mismatches through
`console.error`, so a screen that merely renders is not enough to pass.

What these cannot cover: anything requiring App Bridge or a real admin session. The harness has
no App Bridge. Save-bar behaviour, leave-confirmation and the embedded navigation are verified
in a real admin, which needs approval that has not been given.

## Removal plan

The override comes out when the last `@shopify/polaris` import does. That is the end of Stage 7
in the campaign plan, and it is reached one screen at a time.

### Per screen, as it is rebuilt

| Polaris React | Replacement |
|---|---|
| `Frame` + `Toast` | `showToast` (`app/components/ui/toast.ts`) |
| `Modal` | `s-modal` + `useOverlay` (`app/components/ui/useOverlay.ts`) |
| `TextField`, `Select`, `Checkbox` | `s-text-field`, `s-select`, `s-checkbox` |
| `Popover` + `ActionList` | `s-menu` with a `commandFor` trigger |
| `Autocomplete` | `s-search-field` plus an app-owned result list |
| `RangeSlider` | `s-number-field` (no Polaris web-component slider exists) |
| `Skeleton*` | `s-spinner`, or a static placeholder |
| `AppProvider` (Polaris React) | deleted from `app/routes/app.tsx` |

Progress is measurable, not a matter of opinion:

```sh
grep -rl 'from "@shopify/polaris"' app/ | grep -v '\.test\.' | wc -l
```

22 when the migration started (2026-11-14), counting `root.tsx` and `app.tsx` themselves. It
reaches zero before the override is removed.

### The last step

1. No `@shopify/polaris` import remains in `app/`.
2. Remove `<PolarisAppProvider>` from `app/routes/app.tsx` and the Polaris stylesheet import
   from `app/root.tsx`.
3. `npm uninstall @shopify/polaris`.
4. Delete the `overrides` entry for it from `package.json`.
5. Delete `tools/preview/e2e/polaris-react.spec.ts`, which has nothing left to guard.
6. Full suite, typecheck, lint, build and a browser pass.

### If the override fails before then

The symptom would be a Polaris React component misbehaving in a way the browser suite catches —
an overlay that does not open, a field that stops tracking state. The response is to migrate
that component's screens ahead of their stage, not to pin React back: the rebuilt screens
already depend on React 19.

## Coexistence rules while both are mounted

- **One Polaris per page.** `AppProvider` from `@shopify/shopify-app-react-router` renders the
  Polaris web components script. Never add a second script tag; two Polaris bundles on one page
  make the app throw.
- **No screen mixes the two.** A screen is either rebuilt or legacy, chosen by the per-store
  flag in `app/services/redesignFlag.server.ts`. Half-migrated screens would multiply the
  surface this override has to hold up.
- **Shared components pick a side.** `app/components/ui/` components used by both — `Table`,
  `WorkspaceTabs`, `ContextualSaveBar` — must not import Polaris React, so they can be used
  from a rebuilt screen without dragging the old library back in.

## Related

- `DESIGN.md` — the two-layer rule: Polaris owns the controls, the brand owns what the app draws
- `app/services/redesignFlag.server.ts` — the per-store flag
- `app/components/ui/appBridge.ts` — the App Bridge readiness guard every adapter shares
