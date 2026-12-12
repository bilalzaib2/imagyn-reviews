// The editor's "Your reviews" preview: the store's most-reviewed product, read with the same
// published-only filters as the storefront, scoped to the store.
import { beforeEach, describe, expect, it, vi } from "vitest";

const groupBy = vi.fn();
const findProduct = vi.fn();
vi.mock("../db.server", () => ({ default: { review: { groupBy }, product: { findFirst: findProduct } } }));
vi.mock("./productGroup.server", () => ({ getGroupedProductIds: vi.fn(async (id: string) => [id, "grouped_1"]) }));
const gallery = vi.fn(async () => [{ id: "m1", reviewId: "r1", type: "IMAGE", url: "u", thumbnailUrl: "t", width: 1, height: 1 }]);
vi.mock("./reviewMedia.server", () => ({ getProductMediaGallery: gallery }));
const page = vi.fn<(ids: string[], options: unknown) => Promise<unknown>>(async () => ({
  reviews: [
    {
      id: "r1", reviewerName: "Ana", verifiedPurchase: true, rating: 5, title: "Lovely", content: "Great.",
      createdAt: new Date("2026-12-01T00:00:00Z"), reply: null, repliedAt: null, helpfulCount: 1, notHelpfulCount: 0,
      reviewerEmail: "ana@example.com", media: [],
    },
  ],
  total: 1,
  hasMore: false,
}));
vi.mock("./review.server", () => ({
  getPublicReviewSummary: vi.fn(async () => ({ averageRating: 5, totalReviews: 1 })),
  getStorefrontProductReviewPage: page,
}));
const ai = vi.fn(async () => ({ summary: "Loved.", recommendation: null }));
vi.mock("./aiSummary.server", () => ({ getAiSummary: ai }));

const { getProductReviewsPreviewData } = await import("./productReviewsPreview.server");

beforeEach(() => vi.clearAllMocks());

describe("getProductReviewsPreviewData", () => {
  it("is null for a store with no published reviews", async () => {
    groupBy.mockResolvedValueOnce([]);
    expect(await getProductReviewsPreviewData("store_1", true)).toBeNull();
  });

  it("reads the most-reviewed product of this store, its grouped products, and no reviewer emails", async () => {
    groupBy.mockResolvedValueOnce([{ productId: "prod_1", _count: { _all: 9 } }]);
    findProduct.mockResolvedValueOnce({ id: "prod_1", name: "Stoneware Mug" });

    const data = await getProductReviewsPreviewData("store_1", true);

    expect(groupBy.mock.calls[0][0].where).toMatchObject({ storeId: "store_1", status: "APPROVED", deletedAt: null, archivedAt: null });
    expect(findProduct.mock.calls[0][0].where).toEqual({ id: "prod_1", storeId: "store_1" });
    expect(page.mock.calls[0][0]).toEqual(["prod_1", "grouped_1"]);
    expect(gallery).toHaveBeenCalledWith(["prod_1", "grouped_1"]);
    expect(data?.productName).toBe("Stoneware Mug");
    expect(data?.reviews[0]).not.toHaveProperty("reviewerEmail");
    expect(data?.aiSummary).toEqual({ summary: "Loved.", recommendation: null });
  });

  it("leaves the AI summary out when the store does not show it on product reviews", async () => {
    groupBy.mockResolvedValueOnce([{ productId: "prod_1", _count: { _all: 9 } }]);
    findProduct.mockResolvedValueOnce({ id: "prod_1", name: "Stoneware Mug" });

    const data = await getProductReviewsPreviewData("store_1", false);
    expect(data?.aiSummary).toBeNull();
    expect(ai).not.toHaveBeenCalled();
  });
});
