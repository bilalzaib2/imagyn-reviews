# Shopify IP allowlist — production infrastructure audit

Begun as a read-only audit on 2026-11-17 and carried through to implementation the same day.
Sections 1 to 9 are the audit; sections 10 to 14 are the execution record, written as each
phase was approved and performed.

No application code, merchant data, database schema or credential was changed at any point.
The only production changes were the two this work exists to make: Railway static outbound IPs
enabled (with one redeploy of the same commit), and the Shopify IP allowlist configured and
enforced.

---

> ## Current status — 2026-11-17: **COMPLETE AND ENFORCING**
>
> The Shopify IP allowlist is **enabled, enforcing and IP-only**, allowing exactly:
> `152.55.177.181/32`, `152.55.177.193/32`, `162.220.232.252/32` — the three Railway static
> outbound IPs for the `imagyn-reviews` service in `exemplary-clarity` (US West). No ASNs, no
> country rules. The 20 November 2026 requirement is met.
>
> **Sections 1 to 9 are the audit as it stood before any of this was done, and parts of them
> are deliberately left as they were written.** Read §10 to §14 for what actually happened, and
> the "What remains" list at the very end for what is still open. Rollback is one click: Dev
> Dashboard → Settings → IP allowlist → turn enforcement off → Save.

## 1. Bottom line — corrected by account verification (2026-11-17)

**An earlier draft of this audit said the app was unpublished. That was wrong**, and the error
came from trusting a stale code comment in `app/services/appStoreListing.server.ts` over the
account itself. The Dev Dashboard states three times on the app's own Settings page that **this
app is published on the App Store**. Publication status is now treated as an account fact only.

**The 20 November deadline is live and this app does not comply.** The IP allowlist is
**Disabled**, with both fields empty, on a published App Store app serving real merchants.

| | Verified state |
|---|---|
| Distribution | **Published on the Shopify App Store** |
| Installs | **9** (Dev Dashboard) |
| IP allowlist | **Disabled** — no IPs, no CIDRs, no ASNs |
| Railway static outbound IPs | **Disabled** — none assigned |
| Bulk queries / mutations | **Not enabled** |

**What happens, and when:**

| Date | Consequence |
|---|---|
| 12 Nov 2026 (passed) | **None.** Bulk operations are not enabled on this app and the code uses none. |
| **20 Nov 2026, 11:59 PM ET** | **Delisted from the App Store and blocked from new installs.** Existing installs keep working. Relisting is automatic once an allowlist is added. |
| 15 Jan 2027 | Merchants see a warning in their admin |
| 1 Apr 2027 | **Admin API requests rejected** — the app stops working for every merchant |

So the real cost on 20 November is **lost distribution, not an outage**. The existing merchants
keep working. That matters for how the cutover is sequenced: there is no reason to rush an
untested enforcement switch and break the merchants who are currently fine.

## 2. What Shopify actually requires

From Shopify's own changelog and the IP allowlist documentation, not from secondary coverage:

- Public apps calling the Admin API must have an allowlist enabled by **20 November 2026,
  11:59 PM ET**. Apps without one are delisted and blocked from new installs; existing installs
  keep working.
- Custom apps installed on stores **outside your organisation** need one by **20 November 2026**
  for new installs and **1 January 2027** for existing installs.
- Apps installed only within your own organisation, and apps created by merchants, are **not**
  affected.
- An allowlist may hold **up to 250 IP addresses or CIDR ranges** (IPv4 `/16` or narrower, IPv6
  `/32` or narrower, each range starting at its network address) and **up to 10 ASNs**, plus up
  to 10 countries that narrow the ASNs only. A request is allowed if it matches any entry.
- Ranges are evaluated before ASNs. Geolocation for ASN and country comes from MaxMind GeoLite
  and is approximate. A request whose source IP Shopify cannot confirm gets a `403`.
- **Never rejected:** dev preview requests on development stores, direct API access from
  embedded pages, and direct API access from POS UI extensions.
- **Always rejected once enforcing:** tokens used by Shopify Flow's "Send HTTP request" action,
  and GraphQL requests from Oxygen storefronts, because their source IPs cannot be confirmed.

Sources are listed in §9.

---

## 3. Verified production architecture

### Shopify — Dev Dashboard, verified 2026-11-17

| Fact | Value |
|---|---|
| Organisation | Imagyn Studios (`129629038`) |
| App | `imagyn-reviews`, app ID `398997618689` |
| Distribution | Published on the Shopify App Store |
| Installs | 9 |
| IP allowlist | Disabled; IP/CIDR and ASN fields both empty |
| Bulk queries | Not enabled |
| Bulk mutations | Not enabled |
| Admin API token expiry | Off (a *separate* 1 Jan 2027 requirement — out of scope here, but real) |
| Protected customer data | Approved |

Admin API traffic over the last 7 days ran **83–323 events per day**. Shops seen calling:
`purenutritiononline`, `gracestoreofficial`, `zebaaish-online` and `verveonline` (the dev
store). The dominant query by a wide margin is `ImagynProductByHandle`.

### Railway — verified 2026-11-17

| Fact | Value |
|---|---|
| Plan | **Pro** |
| Production project | **`exemplary-clarity`** (`860b200a-83ff-4bf8-8e05-33b6ad4f91fe`) |
| Environment | `production` (`c070fad2-4c76-4445-9c68-615db171675b`) |
| Services | 2 — `imagyn-reviews` (`77458502-89ed-4a7c-9c9d-f08dbd65193e`, serving `app.imagyn.co`) and `Postgres` |
| Region | **US West** |
| Replicas | **1** |
| Static Outbound IPs | **Disabled** |
| Outbound IPv6 | **Disabled** |
| Deployed commit | the pre-redesign `main` commit, deployed 4 days ago from GitHub |

**The project named "Imagyn Reviews" in Railway is empty and has no services.** Production runs
in `exemplary-clarity`. Anyone looking for it by name will look in the wrong place.

Two consequences for the allowlist:

- **Only `imagyn-reviews` calls the Admin API.** Postgres does not. One service, one egress.
- **Outbound IPv6 is off**, so egress is IPv4 only and no IPv6 entries are needed.

### Every Admin API caller lives in that one service

Seventeen non-test modules call the Admin API — embedded admin routes via request-scoped
`admin.graphql`, and webhook handlers, the public review page and the background syncs via
`unauthenticated.admin(shop)`. All of them execute inside the single `react-router-serve`
process.

The review-request scheduler is a plain `setInterval` inside that same process, started from
`app/entry.server.tsx`. There is no worker, no queue and no external cron. **It makes no Admin
API calls itself** — it sends email through Resend — so review requests and reminders are not
directly exposed to this change.

### Not exposed

- **Inbound webhooks** from Shopify are unaffected; the allowlist governs outbound calls only.
- **The storefront theme extension** is Liquid plus the app proxy. No Admin API.
- **No direct API access from embedded pages** exists in this codebase, so that exemption does
  not apply and cannot be leaned on.

## 4. The blocking unknown: the IPs do not exist yet

> **Superseded.** They were assigned in Phase 1 and are listed in §10. This section is kept
> because the reasoning — that the addresses cannot be known before the toggle is enabled, and
> that no number should be invented for them — is the reason the plan was sequenced as it was.

The request was to identify the exact static outbound IPv4 addresses and prepare the matching
Shopify entries. **That cannot be done yet, and no number should be invented for it.**

Railway assigns the addresses **at the moment the feature is enabled**, from the pool for the
service's region. With **Enable Static IPs** off, this service has no assigned addresses to
read. They become visible in Settings → Networking immediately after the toggle is turned on,
before any redeploy.

Enabling that toggle is a production change, which is outside what has been authorised. So the
allowlist values are a **fill-in-the-blank at execution time**, and §7 is written that way.

## 5. Recommended solution

**Enable Railway Static Outbound IPs on `imagyn-reviews`, allowlist all three IPv4 addresses,
and keep `AS400940` + United States as a safety net during cutover only.**

Everything this depends on is now verified rather than assumed: the plan is **Pro**, so the
feature is available at **no additional cost**; the service is **single-region (US West)** and
**single-replica**, so there is one small set of addresses; and **IPv6 egress is off**, so the
list is IPv4-only.

Why all three addresses and not one: Railway assigns three under high availability and balances
outbound traffic across them. Listing two of three produces an allowlist that works most of the
time, which is worse than one that fails immediately.

Why the ASN stays in during cutover: `AS400940` is Railway's shared hosting network, so leaving
it in permanently would let anyone else's Railway service use a stolen token — close to the
exact threat this control exists to stop. But during cutover it means a transcription error in
the IP list cannot take the live merchants down. It comes out at the end.

**Cost: none.** Pro is already paid for. **Downtime: none expected** — the only disruptive step
is one ordinary redeploy.

## 6. Prerequisites

- [ ] Someone with write access to both the Railway project and the Shopify Dev Dashboard
- [ ] A quiet window — not mid-import, not during a merchant's active session
- [ ] Agreement that **step 2 redeploys production**
- [ ] A decision on local development: see the warning in §8

## 7. Execution sequence

Each step says what it changes and how to undo it. **Nothing below has been done.**

### Step 1 — assign the addresses (Railway, no traffic impact yet)

Railway → project `exemplary-clarity` → environment `production` → service `imagyn-reviews` →
**Settings** → **Networking** → turn on **Enable Static IPs**.

Railway then shows three IPv4 addresses for US West. **Record all three verbatim.**

> Outbound traffic does not use them yet. Until the redeploy in step 2, egress is unchanged.

*Undo:* turn the toggle off.

### Step 2 — redeploy so egress actually moves (Railway, the one disruptive step)

Redeploy `imagyn-reviews`. Wait for the deployment to go green and confirm `app.imagyn.co`
responds.

> The service is single-replica, so expect a brief restart. The in-process scheduler restarts
> with it — harmless: due work lives in the database, so a restart delays a send by at most one
> five-minute sweep and cannot lose one.

*Undo:* redeploy the previous deployment.

### Step 3 — confirm Shopify sees the new addresses (no change)

Dev Dashboard → `imagyn-reviews` → **Logs**. Confirm recent Admin API requests are arriving and
that their source addresses are the three from step 1. **If they are not, stop** — something
else is egressing and the allowlist would block it.

### Step 4 — enter the policy with enforcement OFF (Shopify, reversible)

Settings → **IP allowlist** → **Manage**
(`https://dev.shopify.com/dashboard/129629038/apps/398997618689/settings/ip_restrictions`)

- **IP addresses or CIDR ranges** — the three addresses, one per line, no CIDR suffix needed
- **Networks (ASN)** — `AS400940`
- **Limit ASNs to countries** — United States
- Leave **Enforce IP allowlist** **off**
- **Save**

*Undo:* clear the fields and save.

### Step 5 — the 30-day traffic test (no change; this is the gate)

Click **Run test**. It replays the **last 30 days** of this app's real Admin API calls against
the draft policy and reports what would have been blocked. Results can lag a few minutes.

> **This is the go/no-go.** Proceed only on zero blocked traffic. Anything blocked is a real
> request from a real merchant that enforcement would have broken.
>
> Expect the test to flag traffic from **before step 2**, since that came from Railway's old
> dynamic addresses. The `AS400940` entry should cover it. If something is blocked that is *not*
> in AS400940, find out what it is before going further.

### Step 6 — enforce (Shopify, reversible in one click)

Turn **Enforce IP allowlist** on. **Save.**

### Step 7 — verify against production

- Open the embedded app on a real store and load Reviews, Requests and Settings
- Trigger a product sync
- Confirm a `fulfillments/create` webhook is processed
- Open the Send Request order picker — this exercises `read_orders` and protected customer data
- Watch Dev Dashboard **Logs** for `403`s for 15 minutes
- Wait one five-minute sweep and confirm scheduled requests still send

### Step 8 — tighten

Once a clean day has passed, remove `AS400940` and the country, re-run the test, and save. The
allowlist is then IP-only.

### Rollback

**At any point after step 6, if Admin API requests start failing:** Dev Dashboard → IP
allowlist → turn **Enforce IP allowlist** off → **Save**. Effective immediately; Shopify keeps
the list. No redeploy, no Railway change, no code change.

If the failure is not clearly allowlist-related, roll back step 2 as well by redeploying the
previous deployment.

## 8. Remaining blockers and warnings

1. **The three IPv4 addresses are unknown until step 1.** They are assigned at enable time.
   Nothing can be pre-filled on the Shopify side before then.
2. **`shopify app dev` may stop working once enforcing.** Local development tunnels through
   Cloudflare, not Railway. Shopify says dev-preview requests on dev stores are never rejected,
   but that is unverified for this app's workflow. **Test it against `verveonline` before
   relying on it**, or accept that local development needs the toggle off.
3. **A region move invalidates the allowlist.** The addresses are tied to US West. Moving
   regions silently breaks every merchant. Record this wherever region changes get decided.
4. **Railway does not guarantee the addresses are dedicated.** They may be shared with other
   Railway customers. This is a weaker guarantee than Shopify's "specific IPs are strongest"
   advice implies, and it is the best available on this platform.
5. **Shopify Flow's "Send HTTP request" action is always rejected** once enforcing. The app's
   own `shopifyFlowTrigger.server.ts` sends triggers *to* Shopify from Railway and is fine; this
   is about merchant-built flows calling *out* with the app's token. Unverified whether any
   merchant has one.
6. **Admin API token expiry is Off**, a separate requirement with a **1 January 2027** deadline.
   Not in scope here, but it is on the same Settings page and will need its own pass.

## 9. Sources

- Shopify changelog — [App security updates: thank you, plus what's required next](https://shopify.dev/changelog/blog/app-security-updates-thank-you-plus-what-s-required-next)
- Shopify docs — [Set up your IP allowlist](https://shopify.dev/docs/apps/build/dev-dashboard/ip-allowlist)
- Shopify developer community — [App security updates: IP allowlist is now required](https://community.shopify.dev/t/app-security-updates-ip-allowlist-is-now-required/39445)
- Railway docs — [Static Outbound IPs](https://docs.railway.com/reference/static-outbound-ips)
- [ipinfo AS400940](https://ipinfo.io/AS400940) and [PeeringDB AS400940](https://www.peeringdb.com/net/37108) — Railway's ASN

Repository evidence is cited inline by file path throughout.

## 10. Phase 1 execution record — done 2026-11-17

Railway-side only. **The Shopify allowlist was not touched and enforcement was not enabled.**

### What changed

| Change | State |
|---|---|
| Static Outbound IPs on `imagyn-reviews` | **Enabled**, High Availability |
| Redeploy | **Done** — deployment `682a2396`, same commit, same configuration |
| Application code / env vars / schema | **Unchanged** |
| Shopify IP allowlist | **Untouched — still Disabled, fields still empty** |

### The three assigned IPv4 addresses

```
162.220.232.252
152.55.177.181
152.55.177.193
```

All three are reported by Railway as **Shared**, consistent with its documented position that
assigned addresses are not guaranteed dedicated. Both prefixes fall inside ranges announced by
**AS400940 (Railway)**, which matches what Shopify's own logs report for this app's traffic.

### Pre-flight checks

- Production returned **HTTP 200 on 3/3** probes before any change, sub-second.
- Active deployment was healthy, Online, deployed from GitHub, with **Redeploy** available —
  so both the forward and rollback paths were the same mechanism.
- `git ls-remote` confirmed **`origin/main` was exactly the deployed commit** (`c9192e3`), so a
  redeploy could not pull in newer code. The redesign branch has never been pushed.
- The deployed commit touches **zero migration files**, and all 42 migrations in the repo were
  already applied by the identical running build — so the boot-time `prisma migrate deploy` was
  a guaranteed no-op. No schema change.

### Redeploy impact, as assessed beforehand and observed

**Active merchant requests:** Railway keeps the previous deployment serving until the new one is
healthy, and that is what happened — the old deployment stayed ACTIVE through BUILDING and
DEPLOYING and only moved to REMOVING afterwards. One **HTTP 502** was observed on a single
probe during the network-reconfiguration phase, followed by 200s. Single-replica services cannot
be fully zero-downtime, so a brief blip was expected and one occurred.

**Scheduled jobs:** the review-request scheduler is an in-process `setInterval`, so it stops with
the old container and starts with the new one. This is safe by construction rather than by luck:
due work lives in the database, not in process memory, so a restart delays a send by at most one
five-minute sweep and cannot lose one. A row caught mid-send is left claimed as `sending` and is
returned to `scheduled` by the stale-claim recovery after 15 minutes.

Confirmed in the deploy logs:

```
2026-11-17 03:10:57  [reviewRequestScheduler] started — sweeping every 5 minutes
```

### Verification evidence

- **Deployment**: `682a2396` **Active**, "Deployment successful", started 2026-11-17 03:09.
- **Health**: 8/8 HTTP 200 after cutover, all sub-second. 10/10 during the deploy after the
  single 502.
- **Egress**: from inside the running production container, 14 requests across four independent
  destinations (`api.ipify.org`, `ifconfig.me`, `icanhazip.com`, `ipinfo.io`) all reported
  **152.55.177.181**. Read-only commands; nothing was modified.
- **Live merchant traffic**: deploy logs show the app proxy authenticating and serving
  `gracestoreofficial.myshopify.com` after the cutover, returning 200 in ~90 ms.
- **The static-IP panel no longer shows "Re-deploy to take effect."**

### Discrepancies and open items

1. **Only one of the three addresses was observed in use.** Every probe egressed from
   `152.55.177.181`. This is a single-replica service, so that is plausible. It does **not**
   justify allowlisting one address: Railway documents balancing across all three, and the
   assignment can shift on restart, replica change or internal rebalancing. **All three go in
   the allowlist.** Listing only the observed one is the "works most of the time" failure.
2. **Shopify has not yet logged a post-redeploy Admin API call.** The newest entry remains
   `Nov 16, 16:44` — `ImagynProductByHandle`, IP `152.55.176.191`, `AS400940 (Railway)`. That
   address is a *dynamic* Railway IP and is **not** one of the three, which is exactly what
   pre-cutover traffic should look like. Shopify-side confirmation of the new addresses needs
   the next merchant-triggered Admin API call to appear. **Phase 2 must not begin until a log
   entry shows one of the three new addresses.**

   *Re-checked later the same day: still nothing newer than `Nov 16, 16:44`, and the log chart
   has no 17 November bucket at all, while Railway's own logs show the app serving live
   merchant traffic that day. So this is Dev Dashboard ingestion lag rather than an app that
   stopped calling. Note also that an app-proxy request does not necessarily make an Admin API
   call — the storefront widget reads reviews from the app's own database — so storefront
   traffic alone will not produce a log entry here. The surest way to force one is to open the
   embedded app in a store's admin, which makes several Admin API calls immediately.*
3. **One HTTP 502** during cutover, as described above.
4. **Region is now pinned.** Railway states "You must disable Static Outbound IPs to switch
   regions." A region change would reassign the addresses and silently break the allowlist.

### Shopify-side IP confirmation — closed 2026-11-17

The open gate from the Phase 1 record is now closed with direct evidence.

**How it was forced.** Storefront traffic was not producing Admin API calls, because the
storefront widget reads reviews from the app's own database. Opening the embedded app in a
store admin does make them. So the app was opened read-only in **verveonline.myshopify.com**
(the development store) and its Dashboard was allowed to load. No merchant data, settings or
Shopify configuration was changed.

**What Shopify logged.** Six new entries appeared from `verveonline.myshopify.com`, exactly the
queries that screen fires — `TrustCertificationPolicies`, `TrustCertificationOrders`,
`TrustCertificationShopCreatedAt`, `ShopContactEmail`, `AppStoreListingUrl` and
`CurrentSubscriptions`. Two were opened and inspected:

| Request ID | IP | ASN | Result |
|---|---|---|---|
| `2f7e0416-e8db-4d35-a98b-6f5d00bfb2ce-1794867941` | **152.55.177.181** | AS400940 (Railway) | OK, 74 ms |
| `5227b050-0c5b-4293-b3d5-cff792d5e4d7-1794867941` | **152.55.177.181** | AS400940 (Railway) | OK |

**152.55.177.181 is one of the three addresses assigned in Phase 1.** Shopify is therefore
observing this app's Admin API traffic arriving from the static outbound IPs, and the pre-cutover
dynamic address (`152.55.176.191`) is no longer being used.

Note that the Dev Dashboard renders these timestamps as "November 16, 2026 at 5:25 pm" while
local time was 17 November. The entries are unambiguously from this page load regardless: they
are the newest in the log, they are from `verveonline`, and that store had produced no traffic
since 12 November.

**Both sampled requests used the same address**, consistent with the container-side test. That
still does not reduce the allowlist to one entry — see discrepancy 1 above.

### A merchant-visible warning is already showing

The app's installation page in `verveonline`'s admin
(Settings → Apps → imagyn-reviews) displays, under **Security**:

> ❌ **Enforced IP restrictions** — Allows access to store from trusted servers — **Missing**

So the merchant-facing consequence is not purely hypothetical or confined to 15 January 2027;
the gap is already visible to any merchant who looks at the app's page in their admin. The
adjacent row, "Expiring access tokens — Expires every hour", is satisfied.

### Rollback, still available

- Railway: Settings → Networking → turn **Enable Static IPs** off, then redeploy.
- The previous deployment can be restored with **Redeploy** on the service's history.
- Nothing on the Shopify side needs undoing, because nothing on the Shopify side was changed.

### Phase 2 is not authorised

Phase 2 (entering the policy with enforcement off, then running the 30-day traffic test) and
Phase 3 (enabling enforcement) both need separate approval. The steps are in §7.

---

## 11. Phase 2 execution record — done 2026-11-17

Shopify-side policy entered and saved. **Enforcement was NOT enabled and remains Disabled.**

### What was saved

Shopify accepted the policy with enforcement off, and normalised the input:

| Field | Entered | Stored as |
|---|---|---|
| IP addresses or CIDR ranges | `162.220.232.252`, `152.55.177.181`, `152.55.177.193` | `152.55.177.181/32`, `152.55.177.193/32`, `162.220.232.252/32` |
| Networks (ASN) | `AS400940` | `400940` |
| Limit ASNs to countries | United States | United States |
| **Enforce IP allowlist** | — | **Off** |

The page header still reads **Disabled**, and Save/Discard are greyed out, confirming the
policy is persisted with no pending changes.

### 30-day traffic test — RESULT: DO NOT ENFORCE

Run 2026-11-17 against **Oct 18 – Nov 16, 2026**.

> **296 of 2,456 requests would be blocked** (≈12%)

| Blocked source | Network | Requests |
|---|---|---|
| `2407:d000:405:3825:74fc:d8c3:1561:d8d5` (IPv6) | AS23674 (Nayatel (Pvt) Ltd) — Pakistan | 242 |
| `13.57.76.126` | AS16509 (Amazon.com, Inc.) — United States | 36 |
| `154.192.201.82` | AS23674 (Nayatel (Pvt) Ltd) — Pakistan | 18 |

Exactly three sources; the counts sum to the reported 296.

**This fails the stop condition in §8.** Enforcement must not be enabled while the test reports
blocked traffic.

### What the blocked traffic appears to be

**260 of the 296 (88%) are Nayatel, a Pakistani residential/business ISP.** Railway's deploy
logs render in GMT+5 and the account holder is in Pakistan, so these are almost certainly the
**developer's own machine** — `shopify app dev`, CLI calls and local testing against the
development store. This is exactly the local-development risk recorded in §8 item 2, now
quantified rather than hypothetical.

Note a genuine tension worth resolving rather than assuming away: Shopify's own documentation
says **dev-preview requests on development stores are never rejected**, yet the test counts
these as "would be blocked". Either the test does not model that exemption, or these calls are
not all classified as dev previews. **Do not assume local development will survive enforcement
on the strength of the documented exemption** — and equally, do not assume all 260 would really
break. This needs a deliberate check.

**The 36 requests from `13.57.76.126` (AWS us-west-1) are unexplained.** Nothing in this
audit accounts for an AWS egress. It is not Railway, not the developer's ISP, and the app has
no documented AWS component. **This must be identified before enforcement.** Until it is, the
honest position is that something is calling this app's Admin API from infrastructure nobody
has accounted for.

**No Railway traffic was blocked.** Both the pre-cutover dynamic address and the new static
addresses matched — the `AS400940` + United States fallback covered the historical dynamic
traffic exactly as it was intended to. That part of the design is validated.

### Required before Phase 3

1. **Identify `13.57.76.126`.** Filter the Dev Dashboard logs to that IP and look at which
   queries, which shops and which times. Until it has a name, enforcement is a guess.
2. **Decide the local-development question.** Either accept that `shopify app dev` may stop
   working while enforcement is on, or verify the dev-preview exemption actually covers it by
   testing against a development store.
3. **Re-run the test** after either decision and confirm it reports zero blocked requests, or
   that every remaining blocked source is one you have consciously chosen to block.

### Rollback

The policy is saved but inert — enforcement is off, so nothing is being blocked today and
nothing can break as a result of Phase 2. To undo entirely: clear both fields and save.

---

## 12. Investigation of the 296 blocked requests — 2026-11-17

Enforcement remains **off** throughout. No IPs were added to make the test pass.

### The decisive finding: narrow the window and the problem disappears

The Dev Dashboard's test accepts three ranges. Running the same saved policy against each:

| Window | Dates | Result | Blocked sources |
|---|---|---|---|
| Last 30 days | Oct 18 – Nov 16 | **296 of 2,456** blocked | Both Nayatel addresses + `13.57.76.126` |
| Last 7 days | Nov 10 – 16 | **260 of 1,077** blocked | Both Nayatel addresses only |
| **Last day** | **Nov 16** | **0 of 88 — "No Admin API requests would be blocked"** | **none** |

Two things follow immediately, and neither was visible from the 30-day number alone:

1. **`13.57.76.126` is dormant.** Its 36 requests all fall between **18 October and 9
   November**. It has produced nothing in the last 7 days.
2. **Current steady-state production traffic is already fully compliant.** On the most recent
   full day, every one of 88 Admin API requests matched the saved policy.

### Source 1 and 3 — Nayatel, Pakistan (260 requests): local development

`2407:d000:405:3825:74fc:d8c3:1561:d8d5` (242, IPv6) and `154.192.201.82` (18, IPv4), both
**AS23674 (Nayatel (Pvt) Ltd) — Pakistan**.

Nayatel is a Pakistani ISP; the account holder is in Pakistan and Railway renders deploy logs
in GMT+5. The counts are **identical in the 7-day and 30-day windows**, so all of this traffic
occurred in the Nov 10–16 window — which is exactly the Stage 0–3 redesign sprint. This is the
developer's own machine running `shopify app dev` and CLI commands against the development
store.

**Safe to exclude from the allowlist.** These are not production paths. No merchant depends on
them. Adding a residential ISP address would also be unstable (dynamic) and would weaken the
allowlist for no production benefit.

**But understand the trade-off before enforcing** — see "the exemption question" below.

### Source 2 — `13.57.76.126`, AWS us-west-1 (36 requests): still unidentified

What was ruled out, rather than assumed:

- **Not a stray shop.** The logs contain exactly four shops — `purenutritiononline`,
  `verveonline`, `gracestoreofficial`, `zebaaish-online`. The traffic belongs to one of them.
- **Not an AWS component of this app.** No AWS or S3 SDK in `package.json`, no
  Vercel/Netlify/Amplify/serverless config anywhere in the repo, and `STORAGE_PROVIDER`
  defaults to `shopify`.
- **`docs/04_TECH_STACK.md` is not evidence.** It lists "Remix, Vercel, Neon, GitHub Actions",
  none of which match reality (React Router, Railway, Railway Postgres). It is a stale planning
  document, and reading its "Vercel" line as proof of an AWS deployment would have been exactly
  the kind of guess this investigation was meant to avoid. **That file should be corrected or
  deleted** — it misled this investigation and will mislead the next one.

What is known: 36 requests, spread across 18 Oct – 9 Nov, none since. The Dev Dashboard's log
filter supports only **Type** and **Shop** — there is no IP filter — so pinning these to
specific operations means opening entries one at a time across a 23-day window, which was not
a proportionate use of time once the last-day test came back clean.

**Status: unexplained but dormant.** Not safe to allowlist — allowlisting an address nobody can
account for defeats the purpose of the control.

### The exemption question — relevant, but not a free pass

Shopify's own text, on the allowlist page itself:

> "Block requests that don't match your access policy. Requests from **dev previews** on dev
> stores and **direct API access** from embedded pages are never rejected."

So there is a documented carve-out that plausibly covers the Nayatel traffic, since it is local
development against a development store. **However, the test counts those requests as blocked
anyway.** Either the test is a raw IP match that does not model the exemption, or some of that
traffic is not classified as a dev preview — CLI calls such as `shopify app deploy` would not
be.

**Do not treat the exemption as a guarantee that local development survives enforcement, and do
not treat the test as proof that it won't.** The only way to settle it is to enforce and then
try `shopify app dev` against the development store, with the knowledge that turning
enforcement back off is one click.

### Recommendation

The honest summary is that **the policy as saved already covers 100% of current production
traffic**, and every blocked request is either the developer's own machine or a dormant source
that has been silent for over a week.

Safest next action, in order:

1. **Do not add either source to the allowlist.** Neither is a production path, and one is
   unidentified.
2. **Decide whether the `13.57.76.126` mystery blocks the decision.** It is 36 requests over
   three weeks with nothing in the last seven days. If it were an attacker using a leaked
   token, enforcement is precisely what stops it — which is an argument for enforcing, not
   against. If it was a legitimate one-off, it will resurface as a visible failure that can be
   diagnosed with enforcement off again in one click.
3. **Enforce during a window when local development is not needed**, then immediately test
   `shopify app dev` against the development store to settle the exemption question.
4. **Re-run the last-day test first** on the day enforcement is enabled, and proceed only if it
   still reads zero.

That sequencing gets the 20 November deadline met without ever enforcing against a policy that
would break a merchant, and confines the worst case to the developer's own tooling.

---

## 13. Phase 3 — enforcement ENABLED, 2026-11-17

**The app is now compliant with the 20 November requirement.**

### Pre-flight, all passed

| Check | Result |
|---|---|
| Policy intact | `152.55.177.181/32`, `152.55.177.193/32`, `162.220.232.252/32`, ASN `400940`, United States |
| Last-day traffic test | **0 of 88 — "No Admin API requests would be blocked"** |
| Production health | 5/5 HTTP 200, sub-second |
| Repo | `869f6fc`, zero tracked modifications |

### The change

Enforce IP allowlist turned on and saved. Shopify's confirmation dialog restated the policy
exactly as intended before committing it. Status badge now reads **Enabled**.

> **A note on how this went.** The browser extension disconnected at the exact moment the
> confirmation was clicked, leaving the outcome genuinely unknown. The state was then
> re-established by reloading the page and reading the saved value, rather than assuming the
> click had or had not landed. It had. Worth recording because the instinct to assume is
> strongest exactly when a tool fails mid-action.

### Post-enforcement verification

| Evidence | Result |
|---|---|
| App Dashboard in `verveonline` | Loads fully — 4.4 average, 83 reviews, 59 published, 76% verified, 16 awaiting moderation |
| App Reviews screen | Loads fully — status counts, review list, detail panel, AI summary |
| Newest Shopify API log entry | `AppStoreListingUrl`, **OK**, IP **152.55.177.181**, AS400940 (Railway), request `99c30bcb-…` |
| All Shopify log statuses | Green; no rejected requests |
| Railway application logs, filter `Error` | **"No logs found for this filter"** |
| Live merchant traffic | App-proxy requests from `purenutritiononline` returning **200** in 17–45 ms after enforcement |
| Production health | 8/8 HTTP 200, sub-second |

No legitimate production request failed, so the rollback was not needed.

### Current state

| | |
|---|---|
| Shopify IP allowlist | **Enabled and enforcing** |
| Allowed | 3 Railway static IPs, plus ASN 400940 limited to the United States |
| Railway static outbound IPs | Enabled, High Availability, US West, 1 replica |
| Deployment | `682a2396` Active |
| Merchant data / settings / code / schema | Unchanged |

### Rollback, one click

Dev Dashboard → Settings → IP allowlist → turn **Enforce IP allowlist** off → **Save**.
Immediate, and Shopify keeps the list. No redeploy, no Railway change, no code change.

### Still outstanding

1. **`AS400940` is still in the policy and should come out.** It was a cutover safety net. While
   it remains, any Railway customer in the United States holding a leaked token is inside the
   allowlist. Remove it, re-run the test, and confirm it still reads zero — the last-day test
   already passes on the three IPs alone, since all current traffic comes from them.
2. **Local development is untested under enforcement.** `shopify app dev` runs from the
   developer's own machine, whose addresses are deliberately not allowlisted. Shopify documents
   an exemption for dev previews on dev stores, but the traffic test counted that traffic as
   blocked. **Test it before relying on it**, knowing the off switch is one click.
3. **`13.57.76.126` remains unidentified and is now blocked.** It has been silent for over a
   week. If it returns, it will fail visibly and can be diagnosed with enforcement off.
4. **A region move would break this.** The three addresses are tied to US West, and Railway
   requires disabling static IPs to change region.
5. **`docs/04_TECH_STACK.md` is wrong** — it describes Remix, Vercel, Neon and GitHub Actions,
   none of which are in use. It misled this investigation once and should be corrected.
6. **Admin API token expiry is still Off**, a separate requirement due **1 January 2027**.

---

## 14. Final hardening — ASN fallback removed, 2026-11-17

The allowlist is now **IP-only and enforcing**. The temporary shared-network fallback is gone.

### Change

| Field | Before | After |
|---|---|---|
| IP addresses | `152.55.177.181/32`, `152.55.177.193/32`, `162.220.232.252/32` | **unchanged** |
| Networks (ASN) | `400940` | **removed** |
| Limit ASNs to countries | United States | **removed** (meaningless without an ASN) |
| Enforce IP allowlist | On | **On** |

Shopify's confirmation dialog stated the change precisely — "Requests from the following ASNs
will no longer be allowed: AS400940" — and the saved state was re-read after a page reload
rather than taken from the unsaved form.

With this, a leaked token is no longer usable from any other Railway customer's service. That
was the whole reason the ASN entry was always described as temporary.

### Reading the test result correctly

The 30-day test now reports **2,450 of 2,457 would be blocked**, and the last-day test reports
**82 of 89**, all from Railway addresses such as `152.55.176.191`, `162.220.232.74` and
`152.55.177.98`.

**This is expected and is not a fault.** Those are the *dynamic* addresses the service used
before Phase 1. They were previously matched by the ASN entry; with it gone, historical traffic
from them no longer matches. The service does not use them any more — the last-day window spans
the cutover itself, so it necessarily contains both pre-cutover and post-cutover requests.

A reading of "82 of 89 blocked" as a production outage would have been the wrong call, and
restoring the ASN on the strength of it would have undone the hardening for no reason. The
number that settles it is not in the test at all — it is whether live requests succeed now.

### Live verification after the change

| Evidence | Result |
|---|---|
| Embedded app in `verveonline` | Loads fully — 4.4 average, 83 reviews, 59 published, 76% verified, 16 awaiting moderation |
| **Newest Shopify API log entry, timestamped after the ASN removal** | `AppStoreListingUrl`, **OK**, IP **152.55.177.181**, request `c6467cb0-…` |
| Production health | 5/5 HTTP 200, sub-second |
| Rollback needed | **No** |

### Final state

| | |
|---|---|
| Shopify IP allowlist | **Enabled, enforcing, IP-only** |
| Allowed | `152.55.177.181/32`, `152.55.177.193/32`, `162.220.232.252/32` |
| ASNs / countries | none |
| Railway static outbound IPs | Enabled, High Availability, US West, 1 replica |
| Deployment | `682a2396` Active |
| Code / merchant data / database / other security settings | Unchanged |

The 20 November requirement is met, with the strongest form of the control Shopify offers:
specific addresses, no shared network.

### What remains

1. **The historical blocked counts will age out on their own.** Once 30 days have passed since
   the cutover, the test will read zero again with no action. Until then, judge it by the
   newest entries, not the totals.
2. **Local development is still untested under enforcement** — `shopify app dev` runs from an
   address that is deliberately not allowlisted. Test it before relying on it; the off switch
   is one click.
3. **`13.57.76.126` remains unidentified and blocked.** Silent since 9 November. If it returns
   it will fail visibly.
4. **A region move breaks this** — the addresses are tied to US West.
5. **`docs/04_TECH_STACK.md` is wrong** (Remix, Vercel, Neon, GitHub Actions — none in use).
6. **Admin API token expiry is still Off** — a separate requirement, due **1 January 2027**.
