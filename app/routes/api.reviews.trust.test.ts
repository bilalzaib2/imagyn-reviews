// Exercises api.reviews.trust.tsx's loader — the storefront Trust Badge's data source.
// Regression coverage for two real bugs: (1) the AI section used to show a random single
// product's summary labeled as "what customers are saying" about the store, and (2) the Trust
// Badge itself must never be gated behind certification status — a store with real verified
// reviews still gets a real badge regardless of certification outcome, and regardless of
// whether that outcome depends on COD (COD is an accepted IMAGYN payment method as of the
// 2026-09-10 correction — see trustCertification.server.ts's calculatePaymentMethodsPillar).
import { beforeEach, describe, expect, it, vi } from "vitest";

let trustRecord: {
  status: string;
  paused: boolean;
  verifiedReviewCount: number;
  verifiedAverageRating: number;
  lastCheckedAt: Date;
  certifiedAt?: Date | null;
  graceEndsAt?: Date | null;
} | null;
let storeAiSummaryRecord: { summary: string; positives: string[]; negatives: string[]; reviewCountUsed: number } | null;

vi.mock("../shopify.server", () => ({
  authenticate: {
    public: {
      appProxy: vi.fn(async () => ({})),
    },
  },
}));

vi.mock("../services/store.server", () => ({
  getStoreBySlug: vi.fn(async () => ({ id: "store_1", name: "Verve Handmade" })),
}));

vi.mock("../services/reviewMedia.server", () => ({
  getVerifiedStoreMediaGallery: vi.fn(async () => []),
}));

const getStorefrontAppearanceMock = vi.fn(async () => ({}));
vi.mock("../services/appearance.server", () => ({
  getStorefrontAppearance: getStorefrontAppearanceMock,
}));

const getStoreAiSummaryMock = vi.fn(async () => storeAiSummaryRecord);
vi.mock("../services/aiSummary.server", () => ({
  getStoreAiSummary: getStoreAiSummaryMock,
}));

vi.mock("../services/trustCertification.server", async () => {
  const actual = await vi.importActual<typeof import("../services/trustCertification.server")>(
    "../services/trustCertification.server",
  );
  return {
    getTrustCertification: vi.fn(async () => trustRecord),
    // Verified-only distribution: deliberately different from any all-reviews figure.
    getPublishedVerifiedRatingCounts: vi.fn(async () => ({ 1: 0, 2: 0, 3: 0, 4: 2, 5: 7 })),
    isTrustSnapshotDisplayable: actual.isTrustSnapshotDisplayable,
    showsCertifiedMark: actual.showsCertifiedMark,
  };
});

vi.mock("../db.server", () => ({ default: {} }));

vi.mock("../services/trustCertification.presentation", async () => ({
  ...(await vi.importActual<object>("../services/trustCertification.presentation")),
  PILLAR_STATUS_LABEL: { met: "Met", not_met: "Not met", pending: "Calculating", needs_permission: "Pending" },
  SHOPPER_PILLAR_CRITERIA: { reviewPractices: "At least 95% of verified reviews are published" },
  buildPillarViews: vi.fn(() => [
    { key: "reviewPractices", title: "Review Practices", status: "met" },
    { key: "paymentMethods", title: "Payment & Checkout Availability", status: "not_met" },
  ]),
}));

// The in-app widget settings: defaults, read without a database.
vi.mock("../services/widget.server", () => ({
  getStorefrontWidgetCustomization: vi.fn(async () => (await import("../services/storefrontWidgets.shared")).DEFAULT_STOREFRONT_WIDGETS),
}));

const { loader } = await import("./api.reviews.trust");

function requestFor(shop: string) {
  return new Request(`https://example.com/apps/reviews/trust?shop=${encodeURIComponent(shop)}`);
}

beforeEach(() => {
  trustRecord = {
    status: "not_certified",
    paused: false,
    verifiedReviewCount: 42,
    verifiedAverageRating: 4.6,
    lastCheckedAt: new Date(),
  };
  storeAiSummaryRecord = {
    summary: "Customers consistently praise the quality and fast shipping.",
    positives: ["Quality", "Shipping speed"],
    negatives: [],
    reviewCountUsed: 42,
  };
  getStoreAiSummaryMock.mockClear();
  getStorefrontAppearanceMock.mockClear();
});

describe("api.reviews.trust loader — Trust Badge data", () => {
  it("resolves brand tokens for the trust_badge surface (Global Brand -> Surface Override)", async () => {
    await loader({ request: requestFor("verve.myshopify.com") } as never);
    expect(getStorefrontAppearanceMock).toHaveBeenCalledWith("store_1", "trust_badge");
  });

  it("returns real verified rating and count for a store that is not certified — the badge never depends on certification", async () => {
    const response = await loader({ request: requestFor("verve.myshopify.com") } as never);
    const json = await response.json();

    expect(json.ok).toBe(true);
    expect(json.trust.status).toBe("not_certified");
    expect(json.trust.certified).toBe(false);
    expect(json.trust.verifiedReviewCount).toBe(42);
    expect(json.trust.verifiedAverageRating).toBe(4.6);
  });

  // Shoppers see Imagyn Certified or nothing: a failing or pending store's requirements are
  // not published on its own storefront.
  it("sends no certification criteria for a store that is not certified", async () => {
    const json = await (await loader({ request: requestFor("verve.myshopify.com") } as never)).json();
    expect(json.trust.pillars).toEqual([]);
  });

  // Inside the grace period the mark stays, and the panel is told which requirement needs
  // attention and by when. The 115 script (which reads `certified`) sees no certification.
  it("keeps the mark for an at-risk store inside its grace period, and says so", async () => {
    const graceEndsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    trustRecord = { ...trustRecord!, status: "at_risk", graceEndsAt, certifiedAt: new Date("2026-10-01T00:00:00Z") };
    const json = await (await loader({ request: requestFor("verve.myshopify.com") } as never)).json();
    expect(json.trust.mark).toBe("at_risk");
    expect(json.trust.graceEndsAt).toBe(graceEndsAt.toISOString());
    expect(json.trust.certified).toBe(false);
    expect(json.trust.status).toBe("not_certified");
    expect(json.trust.pillars.map((p: { statusLabel: string }) => p.statusLabel)).toEqual(["Met", "Needs attention"]);
  });

  it("removes the mark once the grace period has ended", async () => {
    trustRecord = { ...trustRecord!, status: "at_risk", graceEndsAt: new Date(Date.now() - 1000) };
    const json = await (await loader({ request: requestFor("verve.myshopify.com") } as never)).json();
    expect(json.trust.mark).toBe("none");
    expect(json.trust.pillars).toEqual([]);
  });

  it.each(["at_risk", "pending", "needs_permission"])("reports a %s store to shoppers only as not certified", async (status) => {
    trustRecord = { ...trustRecord!, status };
    const json = await (await loader({ request: requestFor("verve.myshopify.com") } as never)).json();
    expect(json.trust.status).toBe("not_certified");
    expect(json.trust.pillars).toEqual([]);
  });

  it("does not present a paused store as certified", async () => {
    trustRecord = { ...trustRecord!, status: "certified", paused: true };
    const json = await (await loader({ request: requestFor("verve.myshopify.com") } as never)).json();
    expect(json.trust.certified).toBe(false);
  });

  it("shows nothing from a snapshot no one has been able to recheck for three days", async () => {
    trustRecord = { ...trustRecord!, status: "certified", lastCheckedAt: new Date(Date.now() - 73 * 60 * 60 * 1000) };
    const json = await (await loader({ request: requestFor("verve.myshopify.com") } as never)).json();
    expect(json.trust).toBeNull();
  });

  it("uses the verified-only rating distribution beside the verified average", async () => {
    const json = await (await loader({ request: requestFor("verve.myshopify.com") } as never)).json();
    expect(json.ratingDistribution).toEqual({ 1: 0, 2: 0, 3: 0, 4: 2, 5: 7 });
  });

  it("uses the real store-level AI summary, never a product-level one", async () => {
    const response = await loader({ request: requestFor("verve.myshopify.com") } as never);
    const json = await response.json();

    expect(getStoreAiSummaryMock).toHaveBeenCalledWith("store_1");
    expect(json.storeAiSummary).toEqual({
      summary: "Customers consistently praise the quality and fast shipping.",
      positives: ["Quality", "Shipping speed"],
      negatives: [],
      reviewCountUsed: 42,
    });
    // The old, buggy field must never reappear in the response shape.
    expect(json).not.toHaveProperty("aiSpotlight");
  });

  it("honestly returns null (not a fabricated empty summary) when no store summary has been generated yet", async () => {
    storeAiSummaryRecord = null;
    const response = await loader({ request: requestFor("verve.myshopify.com") } as never);
    const json = await response.json();

    expect(json.storeAiSummary).toBeNull();
  });

  it("still returns real trust data for a certified store — certification and the badge's own data are independent, not exclusive", async () => {
    trustRecord = { status: "certified", paused: false, verifiedReviewCount: 100, verifiedAverageRating: 4.9, lastCheckedAt: new Date() };
    const response = await loader({ request: requestFor("verve.myshopify.com") } as never);
    const json = await response.json();

    expect(json.trust.status).toBe("certified");
    expect(json.trust.certified).toBe(true);
    expect(json.trust.mark).toBe("certified");
    expect(json.trust.verifiedReviewCount).toBe(100);
    expect(json.trust.pillars).toHaveLength(2);
    expect(typeof json.trust.lastCheckedAt).toBe("string");
  });
});
