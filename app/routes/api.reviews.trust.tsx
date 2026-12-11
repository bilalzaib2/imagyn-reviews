import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { getVerifiedStoreMediaGallery } from "../services/reviewMedia.server";
import { getStoreAiSummary } from "../services/aiSummary.server";
import {
  getPublishedVerifiedRatingCounts,
  getTrustCertification,
  isTrustSnapshotDisplayable,
  showsCertifiedMark,
} from "../services/trustCertification.server";
import { PILLAR_STATUS_LABEL, SHOPPER_PILLAR_CRITERIA, buildPillarViews } from "../services/trustCertification.presentation";
import { getStoreBySlug } from "../services/store.server";
import { getStorefrontAppearance } from "../services/appearance.server";
import { getStorefrontWidgetCustomization } from "../services/widget.server";
import { json, isPreflight, preflightResponse, storeSlugFromShop } from "./api.reviews";

// Public, unauthenticated, App-Proxy-verified read for the IMAGYN Trust Badge
// (extensions/imagyn-review-widgets/blocks/trust_badge.liquid) and its click-through modal.
// Same shape/pattern as api.reviews.store.tsx. Deliberately calls getTrustCertification (a pure
// cache read) and NEVER refreshTrustCertification — a storefront request must never trigger a
// live Shopify Admin API call; refreshes only ever happen from an authenticated merchant-admin
// surface (the Dashboard's background refresh or the Settings "Recheck now" action).
//
// Pillar detail is deliberately NOT exposed here — the merchant-facing detail strings
// (trustCertification.server.ts's `reason`/`detail` fields) can mention internal mechanics like
// a missing Shopify API scope, which is meaningless (and a little odd) for a shopper to read.
// Only { key, title, status } is public — enough for a real, honest Met/Pending/Not met
// checklist without leaking merchant-internal implementation detail.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (isPreflight(request)) {
    return preflightResponse();
  }

  await authenticate.public.appProxy(request);

  const url = new URL(request.url);
  const shop = url.searchParams.get("shop")?.trim() || "";

  if (!shop) {
    return json({ ok: false, error: "shop is required." }, { status: 400 });
  }

  const store = await getStoreBySlug(storeSlugFromShop(shop));

  if (!store) {
    return json({ ok: false, error: "Shop not found." }, { status: 404 });
  }

  const [trust, verifiedRatingCounts, media, storeAiSummary, appearance, customization] = await Promise.all([
    getTrustCertification(store.id),
    getPublishedVerifiedRatingCounts(store.id),
    getVerifiedStoreMediaGallery(store.id),
    // Genuinely store-level — synthesized across every approved review in the store, never
    // one product's summary standing in for "what customers say about the store" (that was
    // this endpoint's own bug: getLatestAiSummaryForStore is actually "whichever single
    // product happened to get a ProductAiSummary most recently", despite its name).
    getStoreAiSummary(store.id),
    getStorefrontAppearance(store.id, "trust_badge"),
    getStorefrontWidgetCustomization(store.id),
  ]);

  // No calculation has ever run yet (e.g. a brand-new install whose Dashboard hasn't loaded
  // once) — honestly nothing to show, not a fabricated "pending" state.
  //
  // A snapshot nobody has been able to recheck for three days is treated the same way: the
  // scheduler rechecks daily, so an old one means the store can no longer be checked (app
  // uninstalled, token revoked) and nothing it once showed should still be on display.
  if (!trust || !isTrustSnapshotDisplayable(trust.lastCheckedAt)) {
    return json({ ok: true, trust: null });
  }

  // Shoppers see Imagyn Certified or nothing about certification. A store that is pending,
  // at risk or failing a requirement is not advertised as such on its own storefront; the
  // badge then shows only the verified figures. The criteria are sent only with a certified
  // status, where every one of them is met.
  //
  // `mark` is what the Trust Badge may show:
  //   "certified"  every requirement met
  //   "at_risk"    certified, a requirement now failing, inside the grace period: the mark
  //                stays and the panel says which requirement needs attention and by when
  //   "none"       no certification claim at all
  // `certified` / `status` are what the 115 script reads. They are true only when every
  // requirement is met, so a script that does not know about "at_risk" shows no seal rather
  // than one that says all four requirements pass.
  const showsMark = showsCertifiedMark(trust);
  const mark = !showsMark ? "none" : trust.status === "at_risk" ? "at_risk" : "certified";
  const fullyCertified = mark === "certified";
  const pillars = showsMark
    ? buildPillarViews(trust, null).map((pillar) => ({
        key: pillar.key,
        title: pillar.title,
        status: pillar.status,
        statusLabel: pillar.status === "met" ? PILLAR_STATUS_LABEL.met : "Needs attention",
        criterion: SHOPPER_PILLAR_CRITERIA[pillar.key] ?? null,
      }))
    : [];

  return json({
    ok: true,
    store: { name: store.name },
    trust: {
      mark,
      status: fullyCertified ? "certified" : "not_certified",
      certified: fullyCertified,
      paused: trust.paused,
      verifiedReviewCount: trust.verifiedReviewCount,
      verifiedAverageRating: trust.verifiedAverageRating,
      lastCheckedAt: trust.lastCheckedAt.toISOString(),
      certifiedSince: showsMark && trust.certifiedAt ? trust.certifiedAt.toISOString() : null,
      graceEndsAt: mark === "at_risk" && trust.graceEndsAt ? trust.graceEndsAt.toISOString() : null,
      pillars,
    },
    // Published verified reviews only, matching the verified average it sits beside.
    ratingDistribution: verifiedRatingCounts,
    media,
    storeAiSummary: storeAiSummary
      ? {
          summary: storeAiSummary.summary,
          positives: storeAiSummary.positives,
          negatives: storeAiSummary.negatives,
          reviewCountUsed: storeAiSummary.reviewCountUsed,
        }
      : null,
    appearance,
    customization: { trustBadge: customization.trustBadge },
  });
};
