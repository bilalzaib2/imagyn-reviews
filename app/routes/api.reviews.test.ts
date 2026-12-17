// Exercises api.reviews.tsx's loader — the backend for both the Product Reviews widget and
// the standalone Product AI Summary Theme Block (same endpoint/request shape — see this
// route's own comment on api.reviews.tsx). Regression coverage for the Product AI Summary
// requirements: product context is mandatory (400 without it), and the AI summary returned
// is the real, product-scoped, cache-only ProductAiSummary — never the store-level one.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../shopify.server", () => ({
  authenticate: {
    public: {
      appProxy: vi.fn(async () => ({ admin: {} })),
    },
  },
}));

let storeRecord: { id: string; aiSummaryOnProductReviewsEnabled: boolean };
vi.mock("../services/store.server", () => ({
  getStoreBySlug: vi.fn(async () => storeRecord),
}));

vi.mock("../services/product.server", () => ({
  getOrSyncProductForStoreByShopifyId: vi.fn(async () => ({ id: "product_1", name: "Brown Ceramic Plate" })),
}));

let groupedIds: string[] | null = null;
vi.mock("../services/productGroup.server", () => ({
  getGroupedProductIds: vi.fn(async (productId: string) => groupedIds ?? [productId]),
}));

const getProductReviewsMock = vi.fn(async () => ({ reviews: [] }));
const getStorefrontProductReviewPageMock = vi.fn<(ids: string[], options: Record<string, unknown>) => Promise<{ reviews: never[]; total: number; hasMore: boolean }>>(
  async () => ({ reviews: [], total: 120, hasMore: true }),
);
vi.mock("../services/review.server", async () => {
  const actual = await vi.importActual<typeof import("../services/review.server")>("../services/review.server");
  return {
    getPublicReviewSummary: vi.fn(async () => ({ averageRating: 4.5, totalReviews: 2 })),
    getProductReviews: getProductReviewsMock,
    getStorefrontProductReviewPage: getStorefrontProductReviewPageMock,
    parseStorefrontReviewSort: actual.parseStorefrontReviewSort,
    parseStorefrontReviewFilter: actual.parseStorefrontReviewFilter,
    getVisitorVotes: vi.fn(async () => ({})),
    rankByHelpfulness: vi.fn((reviews: unknown[]) => reviews),
  };
});

const galleryMock = vi.fn<(ids: string[]) => Promise<unknown[]>>(async () => []);
vi.mock("../services/reviewMedia.server", () => ({
  getProductMediaGallery: (ids: string[]) => galleryMock(ids),
}));

let questionsEnabled = false;
let savedReviewSettings: Record<string, unknown> = {};
vi.mock("../services/widget.server", () => ({
  getStorefrontWidgetSettings: vi.fn(async () => ({ type: "review-list", settings: savedReviewSettings })),
  getStorefrontWidgetCustomization: vi.fn(async () => ({
    ...(await import("../services/storefrontWidgets.shared")).DEFAULT_STOREFRONT_WIDGETS,
    productQuestions: { enabled: questionsEnabled },
  })),
}));

const countPublicQuestionsMock = vi.fn(async () => 3);
vi.mock("../services/question.server", () => ({ countPublicQuestions: countPublicQuestionsMock }));

vi.mock("../services/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/permissions")>()),
  getStorePermissions: vi.fn(async () => ({ canUseMultipleWidgetThemes: false })),
}));

vi.mock("../services/appearance.server", () => ({
  getStorefrontAppearance: vi.fn(async () => ({})),
}));

let aiSummaryRecord: { summary: string; recommendation: string | null } | null;
const getAiSummaryMock = vi.fn(async () => aiSummaryRecord);
vi.mock("../services/aiSummary.server", () => ({
  getAiSummary: (...args: unknown[]) => getAiSummaryMock(...(args as [])),
}));

const { loader } = await import("./api.reviews");

function requestFor(params: Record<string, string>) {
  const search = new URLSearchParams(params).toString();
  return new Request(`https://example.com/apps/reviews?${search}`);
}

beforeEach(() => {
  questionsEnabled = false;
  savedReviewSettings = {};
  groupedIds = null;
  galleryMock.mockClear();
  getStorefrontProductReviewPageMock.mockClear();
  countPublicQuestionsMock.mockClear();
  storeRecord = { id: "store_1", aiSummaryOnProductReviewsEnabled: true };
  aiSummaryRecord = { summary: "This product's own customers love the fit and quality.", recommendation: "Great for everyday use." };
  getAiSummaryMock.mockClear();
});

describe("api.reviews loader — Product AI Summary requires real product context", () => {
  it("400s when productId is missing — never guesses or falls back to a store-wide summary", async () => {
    const response = await loader({ request: requestFor({ shop: "verve.myshopify.com" }) } as never);
    expect(response.status).toBe(400);
    expect(getAiSummaryMock).not.toHaveBeenCalled();
  });

  it("400s when shop is missing too", async () => {
    const response = await loader({ request: requestFor({ productId: "123" }) } as never);
    expect(response.status).toBe(400);
  });

  it("with real product context, reads the AI summary for exactly that product", async () => {
    const response = await loader({ request: requestFor({ shop: "verve.myshopify.com", productId: "123" }) } as never);
    const json = await response.json();

    expect(getAiSummaryMock).toHaveBeenCalledWith("product_1");
    expect(json.aiSummary).toEqual({
      summary: "This product's own customers love the fit and quality.",
      recommendation: "Great for everyday use.",
    });
  });

  it("honestly returns null (never a fabricated or store-level fallback) when this product has no summary yet", async () => {
    aiSummaryRecord = null;
    const response = await loader({ request: requestFor({ shop: "verve.myshopify.com", productId: "123" }) } as never);
    const json = await response.json();
    expect(json.aiSummary).toBeNull();
  });
});

describe("api.reviews loader — Show AI Summary display surface (aiSummaryOnProductReviewsEnabled)", () => {
  it("never fetches or returns the AI summary when this surface is disabled", async () => {
    storeRecord.aiSummaryOnProductReviewsEnabled = false;
    const response = await loader({ request: requestFor({ shop: "verve.myshopify.com", productId: "123" }) } as never);
    const json = await response.json();

    expect(getAiSummaryMock).not.toHaveBeenCalled();
    expect(json.aiSummary).toBeNull();
  });

  it("still returns the rest of the product data when the AI summary surface is disabled", async () => {
    storeRecord.aiSummaryOnProductReviewsEnabled = false;
    const response = await loader({ request: requestFor({ shop: "verve.myshopify.com", productId: "123" }) } as never);
    const json = await response.json();

    expect(json.ok).toBe(true);
    expect(json.summary).toEqual({ averageRating: 4.5, totalReviews: 2 });
  });
});

// Reported from production as "the App Proxy is broken on purenutrition.com.pk", with the
// evidence being {"ok":false,"error":"shop and productId are required."} in a browser.
//
// The proxy was healthy throughout: opening /apps/reviews by hand reaches the API root with
// no productId, which is a 400 by design, while every widget request supplies one and
// returns 200. These lock in that distinction so the behaviour can't be "fixed" later by
// quietly making productId optional, and so the message a merchant lands on keeps explaining
// itself instead of reading like an outage.
describe("direct browser visit to the proxy root (the Pure Nutrition report)", () => {
  it("still rejects a request with no productId — productId is NOT optional", async () => {
    const response = await loader({ request: requestFor({ shop: "purenutritiononline.myshopify.com" }) } as never);
    expect(response.status).toBe(400);
  });

  it("explains that this is an endpoint rather than a page, and names the missing parameter", async () => {
    const response = await loader({ request: requestFor({ shop: "purenutritiononline.myshopify.com" }) } as never);
    const body = await response.json();

    expect(body.ok).toBe(false);
    expect(body.error).toContain("productId is required");
    // The sentence a confused merchant actually needs.
    expect(body.error).toContain("not a page you can open directly");
  });

  it("names only the genuinely missing parameter when shop is absent", async () => {
    const response = await loader({ request: requestFor({ productId: "7797228798035" }) } as never);
    const body = await response.json();

    expect(body.error).toBe("shop is required.");
  });

  it("the corrected request — the one every widget actually makes — succeeds", async () => {
    // Same numeric Shopify product id Liquid's {{ product.id }} emits on a product page,
    // which is the form the live storefront sends (verified against purenutrition.com.pk).
    const response = await loader({
      request: requestFor({ shop: "purenutritiononline.myshopify.com", productId: "7797228798035" }),
    } as never);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
  });
});

// The widget pages on the server since version 114. A request without `offset` comes from an
// older cached script and must still get the response that script was written for.
describe("server-side paging", () => {
  const productRequest = (extra: Record<string, string> = {}) =>
    requestFor({ shop: "purenutritiononline.myshopify.com", productId: "7797228798035", ...extra });

  it("serves an older script the latest 50, with no pagination block", async () => {
    getProductReviewsMock.mockClear();
    getStorefrontProductReviewPageMock.mockClear();

    const body = await (await loader({ request: productRequest() } as never)).json();

    expect(getProductReviewsMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ limit: 50 }));
    expect(getStorefrontProductReviewPageMock).not.toHaveBeenCalled();
    expect(body.pagination).toBeNull();
  });

  it("pages on the server when the script sends an offset", async () => {
    getStorefrontProductReviewPageMock.mockClear();

    const body = await (
      await loader({ request: productRequest({ offset: "10", limit: "10", sort: "lowest", filter: "1" }) } as never)
    ).json();

    expect(getStorefrontProductReviewPageMock).toHaveBeenCalledWith(expect.anything(), {
      sort: "lowest",
      filter: "1",
      offset: 10,
      limit: 10,
    });
    expect(body.pagination).toEqual({ offset: 10, total: 120, hasMore: true, sort: "lowest", filter: "1" });
  });

  it("ignores an unknown sort or filter rather than passing it on", async () => {
    getStorefrontProductReviewPageMock.mockClear();

    await loader({ request: productRequest({ offset: "0", sort: "drop table", filter: "9" }) } as never);

    expect(getStorefrontProductReviewPageMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sort: "recent", filter: "" }),
    );
  });
});

describe("isAutomatedSubmission", () => {
  it("flags a filled honeypot", async () => {
    const { isAutomatedSubmission } = await import("./api.reviews");
    expect(isAutomatedSubmission("https://spam.example", "9000")).toBe(true);
  });

  it("flags a form completed faster than a person can", async () => {
    const { isAutomatedSubmission } = await import("./api.reviews");
    expect(isAutomatedSubmission("", "350")).toBe(true);
  });

  it("lets a normal submission through", async () => {
    const { isAutomatedSubmission } = await import("./api.reviews");
    expect(isAutomatedSubmission("", "45000")).toBe(false);
  });

  // A script cached from before version 114 sends neither field.
  it("lets an older script's submission through", async () => {
    const { isAutomatedSubmission } = await import("./api.reviews");
    expect(isAutomatedSubmission("", null)).toBe(false);
  });
});

// Storefront Q&A: the reviews response tells the widget whether to show the Questions tab, and
// costs a count query only on stores that switched it on.
describe("api.reviews loader — storefront questions", () => {
  it("reports questions off, without counting, for a store that has not switched them on", async () => {
    const response = await loader({ request: requestFor({ shop: "verve.myshopify.com", productId: "123" }) } as never);

    expect((await response.json()).questions).toEqual({ enabled: false, total: 0 });
    expect(countPublicQuestionsMock).not.toHaveBeenCalled();
  });

  it("reports the published question count for this product when they are on", async () => {
    questionsEnabled = true;
    const response = await loader({ request: requestFor({ shop: "verve.myshopify.com", productId: "123" }) } as never);

    expect((await response.json()).questions).toEqual({ enabled: true, total: 3 });
    expect(countPublicQuestionsMock).toHaveBeenCalledWith("store_1", "product_1");
  });
});

// Widgets > Product Reviews: the editor's settings reach the block, and the ones the server acts
// on (default sort, gallery) take effect here.
describe("api.reviews loader — Product Reviews settings", () => {
  const paged = (extra: Record<string, string> = {}) =>
    requestFor({ shop: "verve.myshopify.com", productId: "123", offset: "0", limit: "50", ...extra });

  it("sends every setting, normalized, with the defaults filled in", async () => {
    savedReviewSettings = { showHistogram: false, galleryAspect: "portrait", junk: "x" };
    const json = await (await loader({ request: paged() } as never)).json();

    expect(json.widget.settings).toMatchObject({ showHistogram: false, galleryAspect: "portrait", showGallery: true, defaultSort: "recent" });
  });

  it("shows a Free store the list layout even if cards were saved", async () => {
    savedReviewSettings = { layout: "grid" };
    const json = await (await loader({ request: paged() } as never)).json();
    expect(json.widget.settings.layout).toBe("list");
  });

  it("opens on the merchant's default sort when the shopper has not chosen one", async () => {
    savedReviewSettings = { defaultSort: "helpful" };
    const json = await (await loader({ request: paged({ sort: "" }) } as never)).json();

    expect(getStorefrontProductReviewPageMock.mock.calls[0][1]).toMatchObject({ sort: "helpful" });
    expect(json.pagination.sort).toBe("helpful");
  });

  it("a sort the shopper chose wins over the default", async () => {
    savedReviewSettings = { defaultSort: "helpful" };
    await loader({ request: paged({ sort: "lowest" }) } as never);
    expect(getStorefrontProductReviewPageMock.mock.calls[0][1]).toMatchObject({ sort: "lowest" });
  });

  it("reads the gallery from the same grouped products as the list", async () => {
    groupedIds = ["product_1", "product_2"];
    await loader({ request: paged() } as never);
    expect(galleryMock).toHaveBeenCalledWith(["product_1", "product_2"]);
  });

  it("sends no gallery, and reads none, while it is switched off", async () => {
    savedReviewSettings = { showGallery: false };
    const json = await (await loader({ request: paged() } as never)).json();

    expect(json.gallery).toEqual([]);
    expect(galleryMock).not.toHaveBeenCalled();
  });
});
