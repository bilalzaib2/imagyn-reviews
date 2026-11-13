# IMAGYN Reviews — Product

Durable product context for design work. Engineering rules live in `CLAUDE.md`; the visual
system lives in `DESIGN.md`.

## What it is

A Shopify embedded app for collecting, moderating and displaying product reviews, competing
with Judge.me, Loox, Fera and Ali Reviews.

## Who uses it

Shopify merchants and their staff, inside Shopify Admin, usually on a desktop between other
tasks. They moderate a queue, send and track review requests, place widgets on their
storefront, and occasionally change settings. They are not designers and did not come to
admire the interface.

## Surfaces

| Surface | Mode | Notes |
|---|---|---|
| Embedded admin (`/app/*`) | Operate | The merchant completes a task. Scanability, consistency and Shopify-native behaviour outrank expression. Brand lives in precise details. |
| Widget catalog artwork, brand surfaces | Expressive | Original illustration in the artwork palette. |
| Storefront widgets (theme app extension) | The merchant's brand | Styled by the merchant's tokens, not IMAGYN's. |
| Customer pages (`/r/:token`, `/reviews-site/:slug`, unsubscribe) | Read / act | Outside the admin redesign. |

## Primary workflows

1. Moderate reviews: approve, reject with a reason, reply, archive.
2. Request reviews: automatically after fulfilment, or manually by order, customer or CSV.
3. Display reviews: add widgets to the theme, customise them, set the brand.
4. Understand performance: review volume, ratings, request completion.

## Navigation

Reviews, Requests, Widgets, Analytics and Settings in the Shopify sidebar, with Home behind
the app name. Settings holds infrequent configuration only.

## Plans

Free $0 and Pro $9.99/month with a 7-day trial. Defined in `app/services/billing/plans.ts`
and enforced through `app/services/permissions.ts`. Design work never changes either.

## Precedence

Shopify platform conventions, then `DESIGN.md`, then any design-critique recommendation. A
suggestion that would restyle or replace a Polaris control is declined.

## Honesty rules

- Never show a number the product cannot compute from real data.
- Never show a control for a feature that does not exist.
- Never claim a widget is installed without evidence.
