import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";
import { LIVE_REVIEW, ReviewStatus } from "./review.shared";
import { CERTIFICATION_GRACE_DAYS, MIN_STORE_AGE_DAYS, MIN_VERIFIED_REVIEWS, REVIEW_PRACTICES_THRESHOLD } from "./trustCertification.presentation";

// IMAGYN Trust Certification — see the TrustCertification model's own header comment in
// schema.prisma for the full architectural rationale. This file is the ONLY place any pillar
// status is decided; every function below is a pure calculator over already-fetched real
// data, so each one is independently unit-testable without mocking the Shopify SDK, and the
// thin orchestration function at the bottom (refreshTrustCertification) is the only place
// that actually calls the Admin API. No function here ever accepts a "just mark this met"
// input from a caller — that would be exactly the fabricated-certification pattern this
// feature exists to avoid.

export type PillarStatus = "met" | "not_met" | "pending" | "needs_permission";
export type OverallStatus = "certified" | "pending" | "at_risk" | "paused" | "not_certified" | "needs_permission";

// Real, deliberate thresholds — not tunable per merchant (that would let a store lower the
// bar until it passes, which is exactly what "no fake certification" prohibits). Canonical
// values live in trustCertification.presentation.ts (see its own comment); re-exported here
// so every existing import of these two names from this file keeps working unchanged.
export { MIN_VERIFIED_REVIEWS, REVIEW_PRACTICES_THRESHOLD };

export interface ReviewPracticesResult {
  status: PillarStatus;
  percent: number | null;
  reason: string | null;
  /** Published (APPROVED) verified reviews: the only figures a shopper is ever shown. */
  verifiedReviewCount: number;
  verifiedAverageRating: number;
}

// Pillar 1 — Transparent Review Practices. Counts ONLY verifiedPurchase reviews (unverified
// reviews never contribute to this pillar, per the explicit requirement) and asks what share
// of those are actually published (APPROVED). A store that verifies purchases but then
// suppresses the unflattering ones fails this pillar; that is the entire point of it.
export function calculateReviewPracticesPillar(
  verifiedReviews: Array<{ status: string; rating: number }>,
): ReviewPracticesResult {
  const totalVerified = verifiedReviews.length;

  if (totalVerified === 0) {
    return { status: "pending", percent: null, reason: null, verifiedReviewCount: 0, verifiedAverageRating: 0 };
  }

  // The pillar's ratio is over every verified review, so hiding one counts against the store.
  // The count and average it reports are over PUBLISHED verified reviews only: they are what
  // the storefront badge shows, and the badge says it counts published reviews. Before
  // 2026-12-12 they included pending and rejected reviews too.
  const published = verifiedReviews.filter((r) => r.status === ReviewStatus.APPROVED);
  const verifiedReviewCount = published.length;
  const percent = Math.round((verifiedReviewCount / totalVerified) * 1000) / 10; // one decimal
  const verifiedAverageRating =
    verifiedReviewCount === 0
      ? 0
      : Math.round((published.reduce((sum, r) => sum + r.rating, 0) / verifiedReviewCount) * 10) / 10;

  if (totalVerified < MIN_VERIFIED_REVIEWS) {
    return {
      status: "pending",
      percent,
      reason: `Only ${totalVerified} of the required ${MIN_VERIFIED_REVIEWS} verified reviews collected so far.`,
      verifiedReviewCount,
      verifiedAverageRating,
    };
  }

  if (percent >= REVIEW_PRACTICES_THRESHOLD) {
    return { status: "met", percent, reason: null, verifiedReviewCount, verifiedAverageRating };
  }

  return {
    status: "not_met",
    percent,
    reason: `${percent}% of verified reviews are published — ${REVIEW_PRACTICES_THRESHOLD}% is required.`,
    verifiedReviewCount,
    verifiedAverageRating,
  };
}

// Gateway names that do NOT represent a legitimate way for a real customer to have completed
// a purchase — matched case-insensitively against Order.paymentGatewayNames. This is IMAGYN's
// OWN shopper-facing Trust Certification criterion, deliberately distinct
// from (and not a substitute for) Shopify's own Built for Shopify / App Store review
// requirements, which this pillar never touches. IMAGYN's target merchants are heavily
// COD-based — Cash on Delivery is a fully legitimate, Shopify-supported payment method for
// them, not a red flag, so it is never treated as disqualifying here. Only Shopify's own
// test-mode placeholder gateways ("bogus"/"free") are excluded, since those never represent
// a real customer completing a real purchase — a development store's test orders must never
// read as evidence of a working checkout. Deliberately a denylist of exactly those two, not
// an allowlist: an allowlist would incorrectly fail every real gateway not already on it,
// while this denylist only ever excludes Shopify's own known-fake test gateways.
const NON_LEGITIMATE_TEST_GATEWAYS = new Set(["bogus", "free"]);

export interface PaymentMethodsResult {
  status: PillarStatus;
  detail: string | null;
}

// Pillar 2 — Payment & Checkout Availability. Real signal only: Order.paymentGatewayNames
// from actual orders (existing read_orders scope — no new permission). Never infers anything
// from shop.paymentSettings (confirmed via live introspection that field only exposes
// autoCapture/supportedDigitalWallets, not which gateways are configured) — Shopify's Admin
// GraphQL API exposes no authoritative "which payment methods are configured" field to apps,
// so real completed orders are the only honest signal available.
//
// This pillar answers one question: "have customers actually been able to complete a real
// purchase through this store's checkout?" — not "which specific gateway did they use." COD,
// Shopify Payments, card gateways, and every other real-world gateway all count equally
// toward MET; the pillar never depends on which one customers happened to pick, so a
// COD-heavy or COD-only store is never penalized for that distribution (see this file's own
// COD regression tests). This intentionally has no "needs_permission" state (unlike the
// Policy pillar): read_orders is already an unconditionally-granted scope with no additional
// consent gate, so there is no real scenario where this data is permission-blocked —
// inventing one here would itself be a fabricated state.
export function calculatePaymentMethodsPillar(orderGatewayNames: string[][]): PaymentMethodsResult {
  if (orderGatewayNames.length === 0) {
    return { status: "pending", detail: "No orders yet to confirm customers have a working way to check out." };
  }

  const allNames = orderGatewayNames.flat().map((name) => name.trim().toLowerCase());
  const distinctNames = Array.from(new Set(allNames)).filter(Boolean);
  const hasLegitimateGateway = distinctNames.some((name) => !NON_LEGITIMATE_TEST_GATEWAYS.has(name));

  if (hasLegitimateGateway) {
    return {
      status: "met",
      detail: "Customers have a real, working way to complete checkout (Cash on Delivery, card, or any other supported payment method).",
    };
  }

  return {
    status: "not_met",
    detail: "No real completed order exists yet through a working payment method — only Shopify's test-mode gateway has been used.",
  };
}

export interface PolicyResult {
  status: PillarStatus;
  detail: string | null;
}

const TIMEFRAME_PATTERN = /\b\d+\s*(day|days|business day|business days|week|weeks)\b/i;
// `s?` handles the plural forms merchants actually write ("Refunds are...", "Returns
// accepted...") — an earlier version used \brefund\b/\breturn\b, which a word-boundary regex
// never matches inside "Refunds"/"Returns" since there's no boundary between "d"/"n" and a
// trailing "s". Caught by this file's own regression test.
const REFUND_KEYWORD_PATTERN = /\b(refunds?|returns?|exchanges?)\b/i;
const MIN_POLICY_BODY_LENGTH = 80; // strips out a placeholder one-liner, not a real policy

function stripHtml(body: string): string {
  return body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function isMeaningfulPolicy(body: string | null | undefined, keywordPattern: RegExp): { ok: boolean; reason: string } {
  if (!body) return { ok: false, reason: "not published" };
  const text = stripHtml(body);
  if (text.length < MIN_POLICY_BODY_LENGTH) return { ok: false, reason: "too short to be a real policy" };
  if (!keywordPattern.test(text)) return { ok: false, reason: "missing the relevant terms" };
  if (!TIMEFRAME_PATTERN.test(text)) return { ok: false, reason: "missing a stated timeframe" };
  return { ok: true, reason: "" };
}

// Pillar 3 — Transparent Refund Policy. Requires shop.shopPolicies, which requires
// the `read_legal_policies` Admin API scope — confirmed via live GraphQL introspection against
// this app's real, currently-granted scopes that the field is ACCESS_DENIED without it. Until
// that scope is added and merchants re-consent, this pillar is honestly "needs_permission",
// never silently skipped or assumed passing. Once readable, a policy only counts as meaningful
// if it actually states a timeframe — "policy exists" alone is explicitly not sufficient
// (matches the requirement to not use a simplistic exists-check).
//
// The shipping policy is deliberately not part of it (owner decision, 2026-12-17). Many
// legitimate stores — cash-on-delivery stores in particular — state delivery terms at checkout
// or on a contact page rather than in Shopify's shipping-policy field, and certification is about
// review authenticity and honest selling, not about which policy page a store filled in. The
// refund policy stays: it is the buyer's recourse. shippingPolicyBody is still fetched and
// passed in, and ignored here.
export function calculatePolicyPillar(
  policies: { refundPolicyBody: string | null; shippingPolicyBody: string | null } | null,
): PolicyResult {
  if (policies === null) {
    return { status: "needs_permission", detail: "Requires the read_legal_policies scope, which isn't granted yet." };
  }

  const refund = isMeaningfulPolicy(policies.refundPolicyBody, REFUND_KEYWORD_PATTERN);

  if (refund.ok) {
    return { status: "met", detail: "The refund policy states real terms and a timeframe." };
  }

  return { status: "not_met", detail: `Refund policy ${refund.reason}.` };
}

export interface StoreHistoryResult {
  status: PillarStatus;
  detail: string | null;
}

// Pillar 4 — Verified Store History. shop.createdAt needs no extra scope. "Good standing"
// beyond store age is not something this API surface can honestly prove for a third-party
// app (Shopify exposes no "is this shop suspended/flagged" field to apps) — the fact that
// this query succeeded at all (the shop's Admin API is reachable and answering) is the only
// real, non-fabricated proxy available, and is stated as exactly that rather than claimed as
// a stronger guarantee.
export function calculateStoreHistoryPillar(shopCreatedAt: Date, now: Date = new Date()): StoreHistoryResult {
  const ageDays = Math.floor((now.getTime() - shopCreatedAt.getTime()) / (1000 * 60 * 60 * 24));
  const ageMonths = Math.floor(ageDays / 30);

  if (ageDays >= MIN_STORE_AGE_DAYS) {
    return {
      status: "met",
      detail: `Store has been active for ${ageMonths >= 1 ? `${ageMonths} month${ageMonths === 1 ? "" : "s"}` : `${ageDays} days`}.`,
    };
  }

  return { status: "not_met", detail: `Store is ${ageDays} day${ageDays === 1 ? "" : "s"} old — at least ${MIN_STORE_AGE_DAYS} days required.` };
}

export interface TrustPillars {
  reviewPractices: ReviewPracticesResult;
  paymentMethods: PaymentMethodsResult;
  policy: PolicyResult;
  storeHistory: StoreHistoryResult;
}

// The one function that turns four independent pillar results into a single merchant-facing
// status. Priority order is deliberate: a real, proven failure (not_met) always outranks an
// unresolved one (pending/needs_permission) — a store that is actively failing a pillar
// should never be described as merely "pending" just because a different pillar also
// happens to lack data yet.
export function deriveOverallStatus(pillars: TrustPillars, paused: boolean, everCertified: boolean): OverallStatus {
  if (paused) return "paused";

  const statuses = [pillars.reviewPractices.status, pillars.paymentMethods.status, pillars.policy.status, pillars.storeHistory.status];

  if (statuses.includes("not_met")) {
    return everCertified ? "at_risk" : "not_certified";
  }
  if (statuses.includes("needs_permission")) {
    return "needs_permission";
  }
  if (statuses.includes("pending")) {
    return "pending";
  }
  return "certified";
}

export interface TrustCertificationSnapshot {
  status: OverallStatus;
  pillars: TrustPillars;
  verifiedReviewCount: number;
  verifiedAverageRating: number;
  paused: boolean;
  everCertified: boolean;
  certifiedAt: Date | null;
  lastCheckedAt: Date;
  /** When a certified store first failed a requirement; null while every requirement passes. */
  failingSince: Date | null;
  /** The end of the grace period: the mark comes off if a requirement still fails then. */
  graceEndsAt: Date | null;
  /** The last scheduled recheck that could not reach Shopify; null after a success. */
  recheckFailedAt: Date | null;
}

// ---------------------------------------------------------------------------------------------
// The Imagyn Certified lifecycle.
//
//   certified       every requirement met
//   at_risk         was certified, a requirement now fails, and the grace period has not ended:
//                   the mark stays and shoppers are told a requirement needs attention
//   not_certified   failing with no grace left (a store that lost the mark), or never certified
//   pending         still collecting what a requirement needs (never certified yet)
//   needs_permission a Shopify permission is missing: the mark comes off at once, since
//                   nothing can be checked
//   paused          the merchant hid the badge; requirements keep being checked
//
// Pure, so the grace rules are tested without a database.

export interface LifecycleState {
  status: OverallStatus;
  failingSince: Date | null;
  graceEndsAt: Date | null;
}

export function applyCertificationLifecycle(
  pillars: TrustPillars,
  previous: { status: string; everCertified: boolean; failingSince: Date | null; graceEndsAt: Date | null; paused: boolean } | null,
  now: Date,
): LifecycleState {
  const paused = previous?.paused ?? false;
  const statuses = [pillars.reviewPractices.status, pillars.paymentMethods.status, pillars.policy.status, pillars.storeHistory.status];
  const allMet = statuses.every((status) => status === "met");

  if (allMet) {
    return { status: paused ? "paused" : "certified", failingSince: null, graceEndsAt: null };
  }

  // Without a permission nothing can be checked, so nothing can be claimed: no grace.
  if (statuses.includes("needs_permission")) {
    return { status: paused ? "paused" : "needs_permission", failingSince: null, graceEndsAt: null };
  }

  // "at_risk" written before 2026-12-12 meant "lost the mark" and has no failingSince. It must
  // not open a fresh grace period: that would put the seal back on a store that had lost it.
  const wasCertified = previous?.status === "certified" || (previous?.status === "at_risk" && previous.failingSince !== null);
  // A certified store that starts failing (a requirement not met, or one it can no longer
  // establish, such as verified reviews dipping under the minimum) gets the grace period once,
  // measured from the first failing check.
  if (wasCertified || (paused && previous?.failingSince)) {
    const failingSince = previous?.failingSince ?? now;
    const graceEndsAt = previous?.graceEndsAt ?? new Date(failingSince.getTime() + CERTIFICATION_GRACE_DAYS * 24 * 60 * 60 * 1000);
    if (now < graceEndsAt) {
      return { status: paused ? "paused" : "at_risk", failingSince, graceEndsAt };
    }
    return { status: paused ? "paused" : "not_certified", failingSince, graceEndsAt };
  }

  if (statuses.includes("not_met")) {
    return { status: paused ? "paused" : "not_certified", failingSince: previous?.failingSince ?? null, graceEndsAt: previous?.graceEndsAt ?? null };
  }
  return { status: paused ? "paused" : "pending", failingSince: null, graceEndsAt: null };
}

/** Whether shoppers may see the Imagyn Certified mark: certified, or at risk inside its grace. */
export function showsCertifiedMark(snapshot: Pick<TrustCertificationSnapshot, "status" | "paused" | "graceEndsAt">, now: Date = new Date()): boolean {
  if (snapshot.paused) return false;
  if (snapshot.status === "certified") return true;
  return snapshot.status === "at_risk" && snapshot.graceEndsAt !== null && now < snapshot.graceEndsAt;
}

export type CertificationNotice = "certified" | "at_risk" | "lost";

/** Which email, if any, a status change deserves. Each status is announced once. */
export function certificationNoticeFor(
  previousStatus: string | null,
  nextStatus: OverallStatus,
  lastNotifiedStatus: string | null,
): CertificationNotice | null {
  if (previousStatus === nextStatus) return null;
  if (nextStatus === "at_risk" && lastNotifiedStatus !== "at_risk") return "at_risk";
  if (nextStatus === "not_certified" && (previousStatus === "at_risk" || previousStatus === "certified") && lastNotifiedStatus !== "lost") return "lost";
  if (nextStatus === "certified" && lastNotifiedStatus !== "certified") return "certified";
  return null;
}

function toPrismaRow(storeId: string, snapshot: TrustCertificationSnapshot) {
  return {
    status: snapshot.status,
    reviewPracticesStatus: snapshot.pillars.reviewPractices.status,
    reviewPracticesPercent: snapshot.pillars.reviewPractices.percent,
    reviewPracticesReason: snapshot.pillars.reviewPractices.reason,
    paymentMethodsStatus: snapshot.pillars.paymentMethods.status,
    paymentMethodsDetail: snapshot.pillars.paymentMethods.detail,
    policyStatus: snapshot.pillars.policy.status,
    policyDetail: snapshot.pillars.policy.detail,
    storeHistoryStatus: snapshot.pillars.storeHistory.status,
    storeHistoryDetail: snapshot.pillars.storeHistory.detail,
    verifiedReviewCount: snapshot.verifiedReviewCount,
    verifiedAverageRating: snapshot.verifiedAverageRating,
    paused: snapshot.paused,
    everCertified: snapshot.everCertified,
    certifiedAt: snapshot.certifiedAt,
    lastCheckedAt: snapshot.lastCheckedAt,
    failingSince: snapshot.failingSince,
    graceEndsAt: snapshot.graceEndsAt,
    recheckFailedAt: snapshot.recheckFailedAt,
  };
}

// Real orchestration: fetches real Review rows (already-owned Prisma data, no Admin API call)
// plus real Shopify data the caller has already fetched (orders, policies, shop.createdAt) —
// this function itself never calls the Admin API, so it stays trivially testable and the
// route layer stays the only place that needs a real `admin` client.
export async function recalculateTrustCertification(
  storeId: string,
  input: {
    verifiedReviews: Array<{ status: string; rating: number }>;
    orderGatewayNames: string[][];
    policies: { refundPolicyBody: string | null; shippingPolicyBody: string | null } | null;
    shopCreatedAt: Date;
  },
  now: Date = new Date(),
): Promise<TrustCertificationSnapshot> {
  const existing = await prisma.trustCertification.findUnique({ where: { storeId } });

  const reviewPractices = calculateReviewPracticesPillar(input.verifiedReviews);
  const paymentMethods = calculatePaymentMethodsPillar(input.orderGatewayNames);
  const policy = calculatePolicyPillar(input.policies);
  const storeHistory = calculateStoreHistoryPillar(input.shopCreatedAt, now);
  const pillars: TrustPillars = { reviewPractices, paymentMethods, policy, storeHistory };

  const paused = existing?.paused ?? false;
  const everCertifiedSoFar = existing?.everCertified ?? false;
  const lifecycle = applyCertificationLifecycle(
    pillars,
    existing
      ? {
          status: existing.status,
          everCertified: existing.everCertified,
          failingSince: existing.failingSince,
          graceEndsAt: existing.graceEndsAt,
          paused,
        }
      : null,
    now,
  );
  const status = lifecycle.status;
  const nowCertified = status === "certified";

  const snapshot: TrustCertificationSnapshot = {
    status,
    pillars,
    verifiedReviewCount: reviewPractices.verifiedReviewCount,
    verifiedAverageRating: reviewPractices.verifiedAverageRating,
    paused,
    everCertified: everCertifiedSoFar || nowCertified,
    // A store that lost the mark and earns it again is certified from the new date.
    certifiedAt: nowCertified
      ? existing?.status === "certified" || existing?.status === "at_risk"
        ? (existing?.certifiedAt ?? now)
        : now
      : (existing?.certifiedAt ?? null),
    lastCheckedAt: now,
    failingSince: lifecycle.failingSince,
    graceEndsAt: lifecycle.graceEndsAt,
    recheckFailedAt: null,
  };

  const row = toPrismaRow(storeId, snapshot);
  await prisma.trustCertification.upsert({
    where: { storeId },
    create: { storeId, ...row },
    update: row,
  });

  return snapshot;
}

// Pure cache read — never triggers a recalculation or an Admin API call. Every read-only
// surface (Dashboard, Trust Badge) should call this, matching aiSummary.server.ts's own
// getAiSummary convention.
export async function getTrustCertification(storeId: string): Promise<TrustCertificationSnapshot | null> {
  const row = await prisma.trustCertification.findUnique({ where: { storeId } });
  if (!row) return null;

  return {
    status: row.status as OverallStatus,
    pillars: {
      reviewPractices: {
        status: row.reviewPracticesStatus as PillarStatus,
        percent: row.reviewPracticesPercent,
        reason: row.reviewPracticesReason,
        verifiedReviewCount: row.verifiedReviewCount,
        verifiedAverageRating: row.verifiedAverageRating,
      },
      paymentMethods: { status: row.paymentMethodsStatus as PillarStatus, detail: row.paymentMethodsDetail },
      policy: { status: row.policyStatus as PillarStatus, detail: row.policyDetail },
      storeHistory: { status: row.storeHistoryStatus as PillarStatus, detail: row.storeHistoryDetail },
    },
    verifiedReviewCount: row.verifiedReviewCount,
    verifiedAverageRating: row.verifiedAverageRating,
    paused: row.paused,
    everCertified: row.everCertified,
    certifiedAt: row.certifiedAt,
    lastCheckedAt: row.lastCheckedAt,
    failingSince: row.failingSince,
    graceEndsAt: row.graceEndsAt,
    recheckFailedAt: row.recheckFailedAt,
  };
}

// Merchant control: pauses *display* of the badge/certified state without ever touching a
// pillar's own calculated status — the next recalculation still computes real pillar values,
// they're just not surfaced as "certified" while paused. Never a way to force a pillar or the
// overall status to a specific value.
export async function setTrustCertificationPaused(storeId: string, paused: boolean): Promise<void> {
  const existing = await prisma.trustCertification.findUnique({ where: { storeId } });
  if (!existing) return; // Nothing to pause until a first real calculation has ever run.

  const pillars: TrustPillars = {
    reviewPractices: {
      status: existing.reviewPracticesStatus as PillarStatus,
      percent: existing.reviewPracticesPercent,
      reason: existing.reviewPracticesReason,
      verifiedReviewCount: existing.verifiedReviewCount,
      verifiedAverageRating: existing.verifiedAverageRating,
    },
    paymentMethods: { status: existing.paymentMethodsStatus as PillarStatus, detail: existing.paymentMethodsDetail },
    policy: { status: existing.policyStatus as PillarStatus, detail: existing.policyDetail },
    storeHistory: { status: existing.storeHistoryStatus as PillarStatus, detail: existing.storeHistoryDetail },
  };

  // Pausing hides the result and keeps the lifecycle where it is. Unpausing restores what the
  // stored requirement results say now: certified if all pass, at risk only inside a grace
  // period that was already running, otherwise not certified.
  const lifecycle = applyCertificationLifecycle(
    pillars,
    {
      status: existing.failingSince ? "at_risk" : existing.status === "paused" ? "none" : existing.status,
      everCertified: existing.everCertified,
      failingSince: existing.failingSince,
      graceEndsAt: existing.graceEndsAt,
      paused,
    },
    new Date(),
  );

  await prisma.trustCertification.update({
    where: { storeId },
    data: { paused, status: lifecycle.status, failingSince: lifecycle.failingSince, graceEndsAt: lifecycle.graceEndsAt },
  });
}

export const MIN_STORE_AGE_DAYS_EXPORT = MIN_STORE_AGE_DAYS;

// ---------------------------------------------------------------------------
// Real Admin API orchestration — the only part of this file that performs I/O
// against Shopify. Every other export above is a pure calculator; this is the
// thin seam that feeds them real data. Kept deliberately small: one query per
// real fact needed, no speculative fields, no fabrication on failure.
// ---------------------------------------------------------------------------

const ORDER_SAMPLE_SIZE = 50;

interface GraphqlEnvelope<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: { code?: string } }>;
}

// Confirmed live (2026-09) against this app's real @shopify/shopify-api client: admin.graphql()
// does NOT just resolve with an `errors` array in the JSON body for a GraphQL-level error (e.g.
// ACCESS_DENIED) — it REJECTS the promise with a GraphqlQueryError, even on an HTTP 200. That
// error's real shape is `{ body: { errors: { graphQLErrors: [...] } } }` (see
// node_modules/@shopify/shopify-api's throwFailedRequest). Every pillar query here can
// legitimately hit this (most reliably the policies query, before read_legal_policies is
// granted), so this helper normalizes both possible outcomes into one GraphqlEnvelope shape —
// every caller below can keep checking `envelope.errors` without needing to know which path
// the SDK actually took.
function extractGraphqlErrorsFromRejection(error: unknown): GraphqlEnvelope<never>["errors"] | undefined {
  if (typeof error !== "object" || error === null || !("body" in error)) return undefined;
  const body = (error as { body?: { errors?: { graphQLErrors?: GraphqlEnvelope<never>["errors"] } } }).body;
  return body?.errors?.graphQLErrors;
}

async function adminGraphql<T>(
  admin: AdminApiContext,
  query: string,
  variables?: Record<string, unknown>,
): Promise<GraphqlEnvelope<T>> {
  try {
    const response = await admin.graphql(query, variables ? { variables } : undefined);
    return (await response.json()) as GraphqlEnvelope<T>;
  } catch (error) {
    const graphQLErrors = extractGraphqlErrorsFromRejection(error);
    if (graphQLErrors?.length) {
      return { errors: graphQLErrors };
    }
    throw error;
  }
}

interface OrdersGatewayNamesResult {
  orders: { edges: Array<{ node: { paymentGatewayNames: string[] } }> };
}

// Real Order.paymentGatewayNames off the existing read_orders scope (already granted, no new
// permission needed — confirmed via live introspection). Sampled over the most recent orders
// rather than the whole order history: recent payment behavior is what "secure payment methods
// in use" actually needs to answer, and an unbounded scan would be a real, avoidable cost.
async function fetchRecentOrderGatewayNames(admin: AdminApiContext): Promise<string[][]> {
  const envelope = await adminGraphql<OrdersGatewayNamesResult>(
    admin,
    `#graphql
    query TrustCertificationOrders($first: Int!) {
      orders(first: $first, sortKey: CREATED_AT, reverse: true) {
        edges { node { paymentGatewayNames } }
      }
    }`,
    { first: ORDER_SAMPLE_SIZE },
  );

  if (envelope.errors?.length) {
    throw new Error(envelope.errors.map((error) => error.message).join(" "));
  }

  return (envelope.data?.orders.edges ?? []).map((edge) => edge.node.paymentGatewayNames);
}

interface ShopCreatedAtResult {
  shop: { createdAt: string };
}

// shop.createdAt needs no scope beyond what every embedded app already has.
async function fetchShopCreatedAt(admin: AdminApiContext): Promise<Date> {
  const envelope = await adminGraphql<ShopCreatedAtResult>(
    admin,
    `#graphql
    query TrustCertificationShopCreatedAt {
      shop { createdAt }
    }`,
  );

  if (envelope.errors?.length || !envelope.data) {
    throw new Error(envelope.errors?.map((error) => error.message).join(" ") || "Shopify did not return shop data.");
  }

  return new Date(envelope.data.shop.createdAt);
}

interface ShopPoliciesResult {
  shop: { shopPolicies: Array<{ type: string; body: string }> };
}

// Confirmed live (2026-09) that shop.shopPolicies is ACCESS_DENIED without the
// read_legal_policies scope, which isn't in shopify.app.toml yet — that's the one error this
// function treats as an expected, honest "needs_permission" outcome (returns null) rather than
// a failure. Any other error is a real problem and should surface as one, not be silently
// swallowed into a false "needs_permission" reading.
function isLegalPoliciesAccessDenied(errors: GraphqlEnvelope<unknown>["errors"]): boolean {
  return Boolean(
    errors?.some(
      (error) => error.extensions?.code === "ACCESS_DENIED" && /read_legal_policies/i.test(error.message),
    ),
  );
}

async function fetchShopPolicies(
  admin: AdminApiContext,
): Promise<{ refundPolicyBody: string | null; shippingPolicyBody: string | null } | null> {
  const envelope = await adminGraphql<ShopPoliciesResult>(
    admin,
    `#graphql
    query TrustCertificationPolicies {
      shop { shopPolicies { type body } }
    }`,
  );

  if (isLegalPoliciesAccessDenied(envelope.errors)) {
    return null;
  }

  if (envelope.errors?.length || !envelope.data) {
    throw new Error(
      envelope.errors?.map((error) => error.message).join(" ") || "Shopify did not return shop policy data.",
    );
  }

  const policies = envelope.data.shop.shopPolicies;
  return {
    refundPolicyBody: policies.find((policy) => policy.type === "REFUND_POLICY")?.body ?? null,
    shippingPolicyBody: policies.find((policy) => policy.type === "SHIPPING_POLICY")?.body ?? null,
  };
}

// The single entry point route/action code should call. Fetches every real input in parallel
// (Prisma's own Review table for verified reviews — no Admin API needed there — plus the three
// live Shopify queries above) and hands them to recalculateTrustCertification, which is the
// only place the actual pillar/status logic lives.
export async function refreshTrustCertification(
  admin: AdminApiContext,
  storeId: string,
): Promise<TrustCertificationSnapshot> {
  const previous = await prisma.trustCertification.findUnique({
    where: { storeId },
    select: { status: true, lastNotifiedStatus: true, failingSince: true },
  });

  const snapshot = await recalculateFromShopify(admin, storeId);

  // A pre-lifecycle "at_risk" row already lost its mark; moving it to not_certified changes
  // nothing for the merchant, so it is not announced.
  const legacyAtRisk = previous?.status === "at_risk" && !previous.failingSince;
  const notice = legacyAtRisk
    ? null
    : certificationNoticeFor(previous?.status ?? null, snapshot.status, previous?.lastNotifiedStatus ?? null);
  if (notice) {
    await notifyCertificationChange(admin, storeId, notice, snapshot);
  }

  return snapshot;
}

async function recalculateFromShopify(admin: AdminApiContext, storeId: string): Promise<TrustCertificationSnapshot> {
  const [verifiedReviews, orderGatewayNames, shopCreatedAt, policies] = await Promise.all([
    prisma.review.findMany({
      where: { storeId, ...LIVE_REVIEW, verifiedPurchase: true },
      select: { status: true, rating: true },
    }),
    fetchRecentOrderGatewayNames(admin),
    fetchShopCreatedAt(admin),
    fetchShopPolicies(admin),
  ]);

  return recalculateTrustCertification(storeId, { verifiedReviews, orderGatewayNames, policies, shopCreatedAt });
}

// How long a snapshot is trusted before the Dashboard silently triggers a real recalculation
// in the background of a normal page load — keeps the certification honestly current without
// making every single Dashboard visit pay for three extra Admin API calls.
export const TRUST_CERTIFICATION_STALE_MS = 12 * 60 * 60 * 1000; // 12 hours

export function isTrustCertificationStale(lastCheckedAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - lastCheckedAt.getTime() >= TRUST_CERTIFICATION_STALE_MS;
}

// Dashboard-facing read: returns the cached snapshot immediately, and refreshes it for next
// time if it's missing or stale — never blocks a normal page load on Shopify API latency by
// awaiting the refresh itself when a perfectly good (if slightly old) snapshot already exists.
export async function getOrRefreshTrustCertification(
  admin: AdminApiContext,
  storeId: string,
): Promise<TrustCertificationSnapshot> {
  const existing = await getTrustCertification(storeId);

  if (!existing) {
    return refreshTrustCertification(admin, storeId);
  }

  if (isTrustCertificationStale(existing.lastCheckedAt)) {
    refreshTrustCertification(admin, storeId).catch((error) => {
      console.error("Trust Certification background refresh failed:", error);
    });
  }

  return existing;
}

// ---------------------------------------------------------------------------------------------
// Ongoing monitoring. Certification used to be recalculated only when the merchant opened the
// Dashboard, so a store whose merchant never came back kept its last status indefinitely. The
// scheduler now rechecks every store that has a snapshot once a day, with the offline token,
// and the storefront stops showing a snapshot that has not been confirmed for three days.

export const TRUST_RECHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

// A snapshot older than this is not shown to shoppers at all: a seal that cannot be rechecked
// (uninstalled app, revoked token, Shopify outage) must lapse rather than linger.
export const TRUST_DISPLAY_MAX_AGE_MS = 72 * 60 * 60 * 1000;

export function isTrustSnapshotDisplayable(lastCheckedAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - lastCheckedAt.getTime() < TRUST_DISPLAY_MAX_AGE_MS;
}

const TRUST_SWEEP_BATCH = 10;

// A store whose recheck failed (app uninstalled, Shopify withholding order data while a shop is
// under review) is not retried for six hours. Without this the hourly sweep retried it every
// hour and its failures took batch slots from stores that can be checked. In memory on purpose:
// a restart simply tries once more, and the 72-hour display cutoff does the real work.
const TRUST_RETRY_AFTER_FAILURE_MS = 6 * 60 * 60 * 1000;
const trustRecheckFailedAt = new Map<string, number>();

// Rechecks up to TRUST_SWEEP_BATCH stores whose snapshot is older than a day, oldest first.
// A store that fails (no offline session, Shopify error) is skipped; it is picked again on a
// later sweep and, until it succeeds, ages out of the storefront through
// isTrustSnapshotDisplayable.
export async function runTrustCertificationSweep(now: Date = new Date()): Promise<{ due: number; rechecked: number; failed: number }> {
  const backingOff = [...trustRecheckFailedAt.entries()]
    .filter(([, failedAt]) => now.getTime() - failedAt < TRUST_RETRY_AFTER_FAILURE_MS)
    .map(([storeId]) => storeId);

  const due = await prisma.trustCertification.findMany({
    where: {
      lastCheckedAt: { lte: new Date(now.getTime() - TRUST_RECHECK_INTERVAL_MS) },
      ...(backingOff.length > 0 ? { storeId: { notIn: backingOff } } : {}),
    },
    orderBy: { lastCheckedAt: "asc" },
    take: TRUST_SWEEP_BATCH,
    select: { storeId: true, store: { select: { domain: true } } },
  });

  let rechecked = 0;
  let failed = 0;
  for (const row of due) {
    if (!row.store.domain) {
      failed += 1;
      trustRecheckFailedAt.set(row.storeId, now.getTime());
      continue;
    }
    try {
      const { unauthenticated } = await import("../shopify.server");
      const { admin } = await unauthenticated.admin(row.store.domain);
      await refreshTrustCertification(admin as unknown as AdminApiContext, row.storeId);
      trustRecheckFailedAt.delete(row.storeId);
      rechecked += 1;
    } catch (error) {
      failed += 1;
      trustRecheckFailedAt.set(row.storeId, now.getTime());
      // Recorded so the merchant's Trust page can say the last check failed, and when.
      await prisma.trustCertification
        .update({ where: { storeId: row.storeId }, data: { recheckFailedAt: now } })
        .catch(() => undefined);
      // One line, not the whole Response object.
      const reason = error instanceof Error ? error.message : error instanceof Response ? `HTTP ${error.status}` : String(error);
      console.error(`[trustCertification] scheduled recheck failed for store ${row.storeId}: ${reason}`);
    }
  }

  return { due: due.length, rechecked, failed };
}

// Star distribution of PUBLISHED verified reviews: the panel shows it beside the verified
// average, so it must describe the same reviews. It previously showed every approved review.
export async function getPublishedVerifiedRatingCounts(storeId: string): Promise<Record<1 | 2 | 3 | 4 | 5, number>> {
  const rows = await prisma.review.groupBy({
    by: ["rating"],
    where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED, verifiedPurchase: true },
    _count: { _all: true },
  });
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) {
    if (row.rating >= 1 && row.rating <= 5) counts[row.rating as 1 | 2 | 3 | 4 | 5] = row._count._all;
  }
  return counts;
}

// ---------------------------------------------------------------------------------------------
// Merchant notices. A change to at risk, a lost mark, and a newly earned mark are each emailed
// once (certificationNoticeFor), to the address the merchant chose for review notifications,
// else the shop owner's email. The Trust page states the same thing in the app; the email is
// for a merchant who is not looking. Never throws: a failed email is retried on the next check
// because lastNotifiedStatus is only written after a successful send.

function adminTrustUrl(domain: string | null): string {
  const handle = domain?.replace(/\.myshopify\.com$/, "");
  return handle
    ? `https://admin.shopify.com/store/${handle}/apps/imagyn-reviews/app/settings/trust`
    : `${(process.env.SHOPIFY_APP_URL || "https://app.imagyn.co").replace(/\/$/, "")}/app/settings/trust`;
}

function formatNoticeDate(date: Date): string {
  return date.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

const PILLAR_NAMES: Record<keyof TrustPillars, string> = {
  reviewPractices: "Transparent review practices",
  paymentMethods: "Real completed orders",
  policy: "Clear refund policy",
  storeHistory: "Established store",
};

export function failingRequirementNames(pillars: TrustPillars): string[] {
  return (Object.keys(PILLAR_NAMES) as Array<keyof TrustPillars>)
    .filter((key) => pillars[key].status !== "met")
    .map((key) => PILLAR_NAMES[key]);
}

export function buildCertificationNotice(
  notice: CertificationNotice,
  snapshot: TrustCertificationSnapshot,
  storeName: string,
): { subject: string; heading: string; paragraphs: string[]; preview: string } {
  const failing = failingRequirementNames(snapshot.pillars);
  const failingText = failing.length > 0 ? failing.join(", ") : "A requirement";

  if (notice === "at_risk") {
    const deadline = snapshot.graceEndsAt ? formatNoticeDate(snapshot.graceEndsAt) : "the end of the grace period";
    return {
      subject: `Imagyn Certified: fix this by ${deadline} to keep the mark`,
      heading: "A certification requirement needs attention",
      preview: `${failingText} is no longer met.`,
      paragraphs: [
        `Today's check found that ${failingText} ${failing.length > 1 ? "are" : "is"} no longer met for ${storeName}.`,
        `Your store keeps the Imagyn Certified mark until ${deadline}. Shoppers who open your Trust Badge are told a requirement needs attention. If it is still not met then, the mark comes off your storefront until it passes again.`,
      ],
    };
  }
  if (notice === "lost") {
    return {
      subject: "Imagyn Certified: the mark is off your storefront",
      heading: "Your store is no longer Imagyn Certified",
      preview: `${failingText} was not met by the end of the grace period.`,
      paragraphs: [
        `${failingText} was still not met when the grace period ended, so shoppers no longer see the Imagyn Certified mark on ${storeName}. Your Trust Badge still shows your verified rating.`,
        "The mark returns automatically as soon as a daily check finds every requirement met again.",
      ],
    };
  }
  return {
    subject: "Your store is Imagyn Certified",
    heading: "Your store is Imagyn Certified",
    preview: "All four requirements are met.",
    paragraphs: [
      `All four requirements are met, so shoppers who see your Trust Badge on ${storeName} now see the Imagyn Certified mark.`,
      "The requirements are checked every day. If one stops being met you will hear from us, with time to fix it before the mark comes off.",
    ],
  };
}

async function notifyCertificationChange(
  admin: AdminApiContext,
  storeId: string,
  notice: CertificationNotice,
  snapshot: TrustCertificationSnapshot,
): Promise<void> {
  try {
    const store = await prisma.store.findUnique({
      where: { id: storeId },
      select: { name: true, domain: true, newReviewNotifyEmail: true, moderationNotifyEmail: true },
    });
    if (!store) return;

    let to = store.newReviewNotifyEmail || store.moderationNotifyEmail || null;
    if (!to) {
      const envelope = await adminGraphql<{ shop: { email: string | null } }>(
        admin,
        `#graphql
        query TrustCertificationOwnerEmail { shop { email } }`,
      );
      to = envelope.data?.shop.email ?? null;
    }
    if (!to) return;

    const trustUrl = adminTrustUrl(store.domain);
    const content = buildCertificationNotice(notice, snapshot, store.name);
    const { buildNoticeEmail } = await import("./notifications/templates.server");
    const { getEmailProvider } = await import("./notifications/provider.server");
    const email = await buildNoticeEmail(content.subject, {
      eyebrow: store.name,
      heading: content.heading,
      paragraphs: content.paragraphs,
      preview: content.preview,
      buttonLabel: "See the requirements",
      buttonUrl: trustUrl,
    });
    await getEmailProvider().sendEmail({ to, ...email });

    await prisma.trustCertification.update({
      where: { storeId },
      data: { lastNotifiedStatus: notice, lastNotifiedAt: new Date() },
    });
  } catch (error) {
    console.error(`[trustCertification] could not send the ${notice} notice for store ${storeId}:`, error instanceof Error ? error.message : error);
  }
}
