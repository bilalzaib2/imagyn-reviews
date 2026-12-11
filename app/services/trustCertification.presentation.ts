import type { OverallStatus, PillarStatus, TrustCertificationSnapshot } from "./trustCertification.server";

// Real, deliberate thresholds — canonical home is here (not trustCertification.server.ts)
// specifically because these two are the only two Trust Certification constants a route's
// CLIENT-rendered component needs (for an honest progress-bar calculation) — see
// app._index.tsx / app.settings.trust.tsx. A route component importing a value from a
// `.server.ts` module pulls that entire server module (Prisma, Admin API calls) into the
// client bundle, which React Router's build correctly refuses. trustCertification.server.ts
// imports these back from here for its own internal use, so there is still exactly one
// source of truth, not two copies that could drift.
export const MIN_VERIFIED_REVIEWS = 5;
export const REVIEW_PRACTICES_THRESHOLD = 95;
export const MIN_STORE_AGE_DAYS = 90; // ~3 months
// How long a certified store keeps the mark after a requirement starts failing, so a temporary
// lapse (a pending review queue, a policy being rewritten) can be fixed before shoppers lose the
// seal. Shoppers are told a requirement needs attention for the whole of it.
export const CERTIFICATION_GRACE_DAYS = 7;

// Real copy only — every string here describes a genuine PillarStatus/OverallStatus value the
// service layer can actually return, never an invented "looks nice" label. Shared between the
// Dashboard Trust & Certification card and the Settings > Trust & Certification page so the two
// surfaces can never drift into inconsistent wording for the same real state.
export const PILLAR_STATUS_LABEL: Record<PillarStatus, string> = {
  met: "Met",
  not_met: "Not met",
  pending: "Waiting",
  needs_permission: "Needs permission",
};

export type BadgeTone = "success" | "warning" | "neutral";

export const PILLAR_STATUS_TONE: Record<PillarStatus, BadgeTone> = {
  met: "success",
  not_met: "warning",
  pending: "neutral",
  needs_permission: "neutral",
};

export const OVERALL_STATUS_LABEL: Record<OverallStatus, string> = {
  certified: "Certified",
  pending: "Pending",
  at_risk: "At risk",
  paused: "Paused",
  not_certified: "Not certified",
  needs_permission: "Needs permission",
};

export const OVERALL_STATUS_TONE: Record<OverallStatus, BadgeTone> = {
  certified: "success",
  pending: "neutral",
  at_risk: "warning",
  paused: "neutral",
  not_certified: "warning",
  needs_permission: "neutral",
};

export const OVERALL_STATUS_SUMMARY: Record<OverallStatus, string> = {
  certified: "All four Imagyn Certified requirements are met right now.",
  pending: "Still collecting the data needed to check every requirement.",
  at_risk: "A requirement is failing. Your store keeps the Imagyn Certified mark until the end of the grace period below; if it is still failing then, the mark comes off.",
  paused: "Imagyn Certified is hidden on your storefront. The requirements keep being checked every day.",
  not_certified: "At least one requirement isn't met, so shoppers don't see the Imagyn Certified mark. It returns as soon as a daily check finds every requirement met.",
  needs_permission: "Waiting on a Shopify permission before every requirement can be checked.",
};

// What each check requires, written for shoppers: shown in the storefront Trust Badge's details
// panel. Deliberately not PillarView.detail, which speaks to the merchant (reasons, fixes). The
// numbers come from the same constants the calculation uses, so the claim cannot drift from it.
export const SHOPPER_PILLAR_CRITERIA: Record<string, string> = {
  reviewPractices: `At least ${REVIEW_PRACTICES_THRESHOLD}% of verified reviews are published, once ${MIN_VERIFIED_REVIEWS} or more are collected`,
  paymentMethods: "Real orders complete through the store's checkout, Cash on Delivery included",
  policy: "Shipping and refund policies state real terms and a timeframe",
  storeHistory: `The store has been active for ${MIN_STORE_AGE_DAYS} days or more`,
};

export interface PillarView {
  key: string;
  title: string;
  status: PillarStatus;
  detail: string;
  actionLabel?: string;
  actionHref?: string;
  external?: boolean;
}

// Real Shopify Admin URLs for the two pillars whose fix lives outside this app entirely
// (payment provider setup, legal policy text) — built from the store's own real domain, never
// a placeholder. Nothing to link to for Store History (it's purely time-based) or a fully
// "met" pillar.
export function buildPillarViews(trust: TrustCertificationSnapshot, storeDomain: string | null): PillarView[] {
  const paymentSettingsHref = storeDomain ? `https://${storeDomain}/admin/settings/payments` : undefined;
  const legalPolicyHref = storeDomain ? `https://${storeDomain}/admin/settings/legal` : undefined;
  const { reviewPractices, paymentMethods, policy, storeHistory } = trust.pillars;

  return [
    {
      key: "reviewPractices",
      title: "Transparent review practices",
      status: reviewPractices.status,
      detail:
        reviewPractices.reason ??
        (reviewPractices.percent != null
          ? `${reviewPractices.percent}% of verified reviews are published.`
          : "Waiting on your first verified review."),
      actionLabel:
        reviewPractices.status === "not_met"
          ? "Moderate pending reviews"
          : reviewPractices.status === "pending"
            ? "Request more reviews"
            : undefined,
      actionHref:
        reviewPractices.status === "not_met"
          ? "/app/reviews?status=PENDING"
          : reviewPractices.status === "pending"
            ? "/app/requests"
            : undefined,
    },
    {
      key: "paymentMethods",
      title: "Real completed orders",
      status: paymentMethods.status,
      detail: paymentMethods.detail ?? "Waiting on order data.",
      actionLabel: paymentMethods.status !== "met" && paymentSettingsHref ? "Review payment settings" : undefined,
      actionHref: paymentMethods.status !== "met" ? paymentSettingsHref : undefined,
      external: true,
    },
    {
      key: "policy",
      title: "Clear shipping and refund policies",
      status: policy.status,
      detail: policy.detail ?? "Waiting on policy data.",
      actionLabel: policy.status !== "met" && legalPolicyHref ? "Edit shipping & refund policy" : undefined,
      actionHref: policy.status !== "met" ? legalPolicyHref : undefined,
      external: true,
    },
    {
      key: "storeHistory",
      title: "Established store",
      status: storeHistory.status,
      detail: storeHistory.detail ?? "Waiting on store data.",
    },
  ];
}
