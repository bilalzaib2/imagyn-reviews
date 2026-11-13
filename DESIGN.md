# IMAGYN Reviews — Design

The current design direction for the embedded admin. Where this file and
`app/styles/design-system.css` disagree, the stylesheet wins and this file is wrong.

Older design documents in `docs/` (`IMAGYN_DASHBOARD_DESIGN_SYSTEM.md`,
`STOREFRONT_DESIGN_SYSTEM.md`, `11_DESIGN_SYSTEM.md`) and `DESIGN_PRINCIPLES.md` predate this
direction and are superseded where they conflict with it. They are reconciled at the end of
the redesign, not before.

## Two layers

**Platform layer.** Buttons, fields, switches, checkboxes, badges, banners, modals, toasts,
the save bar and navigation belong to Shopify: Polaris components and App Bridge APIs, left
in Shopify's colours. They are never restyled and never replaced with a house equivalent.

**Brand layer.** Forest green and mint apply to what the app owns: the active workspace tab,
a selected row, charts and metric accents, the setup guide, plan and trust cards, empty
states, preview canvases and widget artwork.

A forest-green primary button is therefore not part of this design. It would stop matching
the Shopify button beside it the moment a screen moves to Polaris web components.

## Colour

### Product UI (`--color-*`)

| Role | Value | Token |
|---|---|---|
| Background | `#F6F5F2` | `--color-background` |
| Surface | `#FFFFFF` | `--color-surface` |
| Subtle surface | `#F1F0EC` | `--color-surface-muted` |
| Border | `#E4E1DA` | `--color-border` |
| Primary text | `#1E1F1C` | `--color-text` |
| Secondary text | `#666B63` | `--color-text-muted` |
| Forest | `#1F3A34` | `--color-brand` |
| Forest hover | `#173029` | `--color-brand-strong` |
| Soft green tint | `#E6F0EC` | `--color-brand-soft` |

Derived to complete the ladder, not part of the supplied palette: strong surface `#E9E7E1`,
strong border `#CFCBC1`, tint border `#C5DACF`, control border `#8A8C84`.

### Artwork (`--art-*`)

Widget showcase artwork, illustrations and brand-specific surfaces only. Never an operational
screen.

| Role | Value | Token |
|---|---|---|
| Forest | `#1E3D35` | `--art-forest` |
| Rich teal | `#245247` | `--art-teal` |
| Sage | `#7FA489` | `--art-sage` |
| Mint | `#BFE6CB` | `--art-mint` |
| Fresh mint | `#91D7A8` | `--art-fresh-mint` |
| Pale green | `#E6F3EC` | `--art-pale-green` |
| Fog gray | `#EEF1EE` | `--art-fog` |
| Warm ivory | `#FAF8F3` | `--art-ivory` |
| Muted gold | `#D7BE6A` | `--art-gold` |

Sage, fresh mint and muted gold are fills on light grounds, never text or icons.

### Stars

| Context | Filled | Contrast |
|---|---|---|
| White | `#9A7620` (`--color-star`) | 4.2:1 |
| Page background | `#9A7620` | 3.9:1 |
| Subtle surface | `#9A7620` | 3.7:1 |
| Forest | `#D7BE6A` (`--color-star-on-forest`) | 6.7:1 |

An unfilled star is an outline (`--color-star-empty`), so filled and unfilled differ by shape.
Every rating also shows its number and has an accessible name. The palette's muted gold is
1.8:1 on white and is not used there.

`app/styles/tokens.contrast.test.ts` recomputes every ratio on this page from the stylesheet.

## Typography

- Hierarchy from size and weight. No uppercase labels, no letter-spaced micro-headings.
- Nothing below 12px.
- Tabular figures for any number that sits in a column or changes in place.

## Rules

- Tokens only in stylesheets: no hex literals, no pixel font sizes.
- Icons are SVG. No emoji and no dingbat glyphs (`★ ✓ ✕ ←`) standing in for icons.
- No invented numbers. A comparison is shown only when both periods have real data.
- No placeholder controls. A feature without a backend is absent, not disabled.
- One save pattern: the App Bridge save bar. One toast: `showToast` (`app/components/ui/toast.ts`).
- One in-app link: `AppLink` (`app/components/ui/AppLink.tsx`), which always carries the
  embedded-context query string.

## Widget artwork

Three separate things, never substituted for one another:

1. **Showcase artwork** — original SVG illustration for a catalog card
   (`app/components/widgets/artwork/`).
2. **Interactive preview** — the real storefront code responding to supported settings.
3. **Storefront widget** — the theme block itself.

Artwork grammar: a 4:3 stage on fog, pale green or forest; one soft glow; one subject,
slightly tilted and allowed to crop at the edge; real sample words set at 12 stage units or
larger (about 10px on the smallest catalog card), with anything that would need to be smaller
left out; customer media drawn as vector still-lifes, never raster images or empty tiles; the
storefront context the widget lives in; no sparkle or wand imagery for AI widgets, and no
invented scores. Colours come only from classes in `artwork.module.css`. Pro widgets take the
forest ground. Compositions are registered by block handle in `artwork/index.ts`.

## References

- Altezza CRM: labelled facts in columns, counted tabs, quiet status chips, density without
  clutter. Not taken: its custom sidebar and uppercase field labels.
- Forest-green editorial cards: one deep-forest hero among fog siblings, a tilted cropped
  object, inner glow. Applied to artwork and brand surfaces only.

## Reviewing

The harness renders real screens on fixtures, and a foundations sheet with the tokens, stars,
tabs and artwork at real sizes:

```
npx vite --config tools/preview/vite.config.ts
# http://localhost:5199/?screen=foundations
```
