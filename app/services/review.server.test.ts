// Exercises review.server.ts's storeId ownership checks against a fake in-memory Prisma
// client — no real database. This is the regression suite for the cross-tenant review IDOR
// found in the master feature audit: every mutation must reject an id/productId that belongs
// to a different store with the same generic "not found" a bogus id would produce. See
// widget.server.test.ts / appearance.server.test.ts for the same mocking convention.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewStatus } from "./review.shared";

interface FakeReview {
  id: string;
  storeId: string;
  productId: string;
  productTitle: string | null;
  rating: number;
  title: string | null;
  content: string;
  reviewerName: string;
  reviewerEmail: string | null;
  reviewerLocation: string | null;
  verifiedPurchase: boolean;
  featured: boolean;
  photoUrls: string | null;
  status: string;
  isPublished: boolean;
  reply: string | null;
  repliedAt: Date | null;
  deletedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  media: Array<{ type: string }>;
}

interface FakeProduct {
  id: string;
  storeId: string;
  name: string;
  shopifyProductId: string | null;
}

let reviews: FakeReview[];
let products: FakeProduct[];
let nextId: number;

function seedReview(overrides: Partial<FakeReview> & { id: string; storeId: string; productId: string }): FakeReview {
  const review: FakeReview = {
    productTitle: null,
    rating: 5,
    title: "Great",
    content: "Loved it",
    reviewerName: "Jordan",
    reviewerEmail: null,
    reviewerLocation: null,
    verifiedPurchase: false,
    featured: false,
    photoUrls: null,
    status: ReviewStatus.PENDING,
    isPublished: false,
    reply: null,
    repliedAt: null,
    deletedAt: null,
    // Archive outranks a moderation verdict (see setReviewStatus), so this column decides
    // whether an approval can publish. A seeded review is a live one unless a test says
    // otherwise.
    archivedAt: null,
    createdAt: new Date(),
    // Mirrors review.server.ts's real reviewInclude (always includes media) — setReviewStatus
    // reads review.media directly to derive hasPhoto/hasVideo for issueRewardIfEligible.
    media: [],
    ...overrides,
  };
  reviews.push(review);
  return review;
}

function seedProduct(overrides: Partial<FakeProduct> & { id: string; storeId: string }): FakeProduct {
  const product: FakeProduct = { name: "Test Product", shopifyProductId: null, ...overrides };
  products.push(product);
  return product;
}

vi.mock("../db.server", () => ({
  default: {
    store: {
      // "owner" => maxPublishedReviews is null (unlimited) — the published-review cap is
      // covered by review.server's own pre-existing tests/behavior, not this file's concern.
      // rewardsEnabled: false means issueRewardIfEligible's fire-and-forget call always
      // short-circuits on evaluateEligibility before touching Shopify or email — Rewards'
      // own behavior is covered by rewards.server.test.ts, not this file's concern.
      findUnique: vi.fn(async () => ({ plan: "owner" })),
      findUniqueOrThrow: vi.fn(async () => ({ rewardsEnabled: false, rewardValueType: "percentage", rewardValue: 10, rewardMinRating: 4, rewardRequireVerified: true, rewardRequirePhoto: false, rewardRequireVideo: false })),
    },
    product: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; storeId: string } }) => {
        const product = products.find((p) => p.id === where.id && p.storeId === where.storeId);
        return product
          ? {
              id: product.id,
              storeId: product.storeId,
              name: product.name,
              shopifyProductId: product.shopifyProductId,
              // notifyReviewCreatedFlowTrigger is fire-and-forget and short-circuits without a
              // real shopifyProductId (see its own guard) — every seedProduct in this file
              // defaults to null, so this fake domain is never actually dereferenced further.
              store: { domain: "store.myshopify.com" },
            }
          : null;
      }),
      update: vi.fn(async () => ({})),
    },
    productAiSummary: {
      findUnique: vi.fn(async () => null),
    },
    // issueRewardIfEligible (fired, not awaited, by setReviewStatus on APPROVED) calls
    // evaluateAndIssueReward, which checks for an existing Reward row first — returning null
    // here just means "not evaluated yet." See store.findUniqueOrThrow above for why nothing
    // past this point ever calls Shopify or sends email in this file's tests.
    reward: {
      findUnique: vi.fn(async () => null),
    },
    review: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; storeId: string; deletedAt: null } }) => {
        return reviews.find((r) => r.id === where.id && r.storeId === where.storeId && r.deletedAt === null) ?? null;
      }),
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] }; storeId: string; deletedAt: null } }) => {
        return reviews.filter(
          (r) => where.id.in.includes(r.id) && r.storeId === where.storeId && r.deletedAt === null,
        );
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeReview> }) => {
        const review = reviews.find((r) => r.id === where.id);
        if (!review) throw new Error("Row not found");
        Object.assign(review, data);
        return review;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: { in: string[] }; deletedAt: null }; data: Partial<FakeReview> }) => {
        const targets = reviews.filter((r) => where.id.in.includes(r.id) && r.deletedAt === null);
        targets.forEach((r) => Object.assign(r, data));
        return { count: targets.length };
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const review = seedReview({
          id: `review_${nextId++}`,
          storeId: data.storeId as string,
          productId: data.productId as string,
          reviewerName: data.reviewerName as string,
          content: data.content as string,
          rating: data.rating as number,
        });
        return review;
      }),
      count: vi.fn(async () => 0),
      aggregate: vi.fn(async () => ({ _avg: { rating: null } })),
      groupBy: vi.fn(async () => []),
    },
  },
}));

const {
  approveReview,
  bulkDeleteReviews,
  bulkModerateReviews,
  createReview,
  deleteReply,
  deleteReview,
  getStoreReview,
  rejectReview,
  replyToReview,
  updateReview,
} = await import("./review.server");

beforeEach(() => {
  reviews = [];
  products = [];
  nextId = 1;
  seedProduct({ id: "product_1", storeId: "store_1" });
  seedProduct({ id: "product_2", storeId: "store_2" });
});

describe("cross-tenant review mutation isolation", () => {
  it("updateReview rejects a review belonging to a different store", async () => {
    seedReview({ id: "review_1", storeId: "store_2", productId: "product_2" });

    await expect(updateReview("store_1", "review_1", { content: "Hijacked" })).rejects.toThrow("Review not found.");
    expect(reviews.find((r) => r.id === "review_1")?.content).toBe("Loved it");
  });

  it("deleteReview rejects a review belonging to a different store", async () => {
    seedReview({ id: "review_1", storeId: "store_2", productId: "product_2" });

    await expect(deleteReview("store_1", "review_1")).rejects.toThrow("Review not found.");
    expect(reviews.find((r) => r.id === "review_1")?.deletedAt).toBeNull();
  });

  it("approveReview/rejectReview reject a review belonging to a different store", async () => {
    seedReview({ id: "review_1", storeId: "store_2", productId: "product_2" });

    await expect(approveReview("store_1", "review_1")).rejects.toThrow("Review not found.");
    await expect(rejectReview("store_1", "review_1")).rejects.toThrow("Review not found.");
    expect(reviews.find((r) => r.id === "review_1")?.status).toBe(ReviewStatus.PENDING);
  });

  it("approveReview succeeds for the caller's own review", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });

    const approved = await approveReview("store_1", "review_1");
    expect(approved.status).toBe(ReviewStatus.APPROVED);
    expect(approved.isPublished).toBe(true);
  });

  it("replyToReview/deleteReply reject a review belonging to a different store", async () => {
    seedReview({ id: "review_1", storeId: "store_2", productId: "product_2" });

    await expect(replyToReview("store_1", "review_1", "Thanks!")).rejects.toThrow("Review not found.");
    await expect(deleteReply("store_1", "review_1")).rejects.toThrow("Review not found.");
    expect(reviews.find((r) => r.id === "review_1")?.reply).toBeNull();
  });

  it("getStoreReview returns nothing for a review belonging to a different store", async () => {
    seedReview({ id: "review_1", storeId: "store_2", productId: "product_2" });

    await expect(getStoreReview("store_1", "review_1")).resolves.toBeNull();
  });

  it("updateReview rejects reassigning a review onto another store's product", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });

    await expect(updateReview("store_1", "review_1", { productId: "product_2" })).rejects.toThrow(
      "Product not found.",
    );
    expect(reviews.find((r) => r.id === "review_1")?.productId).toBe("product_1");
  });
});

// The customer's rating and name, and the app's verified-purchase evidence, are not the
// merchant's to rewrite. The fields are gone from UpdateReviewInput; this pins the runtime too,
// since a hand-made POST can carry any key.
describe("updateReview — what a merchant cannot change", () => {
  it("ignores rating, reviewer name and verified purchase", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1", rating: 2, reviewerName: "Sam", verifiedPurchase: false });

    await updateReview("store_1", "review_1", {
      content: "Edited for a typo",
      ...({ rating: 5, reviewerName: "Someone else", verifiedPurchase: true } as Record<string, unknown>),
    });

    const review = reviews.find((r) => r.id === "review_1");
    expect(review?.content).toBe("Edited for a typo");
    expect(review?.rating).toBe(2);
    expect(review?.reviewerName).toBe("Sam");
    expect(review?.verifiedPurchase).toBe(false);
  });

  it("keeps an existing Verified Buyer mark through an edit", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1", verifiedPurchase: true });

    await updateReview("store_1", "review_1", {
      title: "New title",
      ...({ verifiedPurchase: false } as Record<string, unknown>),
    });

    expect(reviews.find((r) => r.id === "review_1")?.verifiedPurchase).toBe(true);
  });
});

describe("review text ceilings", () => {
  it("rejects a body over the server limit on create", async () => {
    await expect(
      createReview("store_1", { productId: "product_1", rating: 5, content: "x".repeat(10_001), reviewerName: "Sam" }),
    ).rejects.toThrow("at most 10,000 characters");
  });

  it("rejects an over-long title or reviewer name on create", async () => {
    await expect(
      createReview("store_1", { productId: "product_1", rating: 5, content: "Fine", title: "t".repeat(201), reviewerName: "Sam" }),
    ).rejects.toThrow("title can be at most 200");
    await expect(
      createReview("store_1", { productId: "product_1", rating: 5, content: "Fine", reviewerName: "n".repeat(101) }),
    ).rejects.toThrow("name can be at most 100");
  });

  it("accepts a review at exactly the body limit", async () => {
    await expect(
      createReview("store_1", { productId: "product_1", rating: 5, content: "x".repeat(10_000), reviewerName: "Sam" }),
    ).resolves.toBeTruthy();
  });

  it("rejects an over-long body on edit", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });
    await expect(updateReview("store_1", "review_1", { content: "x".repeat(10_001) })).rejects.toThrow("at most 10,000");
  });
});

describe("createReview — product ownership", () => {
  it("rejects a productId that belongs to a different store", async () => {
    await expect(
      createReview("store_1", {
        productId: "product_2",
        rating: 5,
        content: "Nice",
        reviewerName: "Jordan",
      }),
    ).rejects.toThrow("Product not found.");
    expect(reviews).toHaveLength(0);
  });

  it("succeeds for a product that belongs to the caller's store", async () => {
    const review = await createReview("store_1", {
      productId: "product_1",
      rating: 5,
      content: "Nice",
      reviewerName: "Jordan",
    });

    expect(review.storeId).toBe("store_1");
    expect(review.productId).toBe("product_1");
  });
});

describe("bulkModerateReviews / bulkDeleteReviews — cross-tenant isolation", () => {
  it("only moderates ids that belong to the calling store, silently skipping the rest", async () => {
    seedReview({ id: "own_1", storeId: "store_1", productId: "product_1" });
    seedReview({ id: "foreign_1", storeId: "store_2", productId: "product_2" });

    const result = await bulkModerateReviews("store_1", ["own_1", "foreign_1"], ReviewStatus.APPROVED);

    expect(result.count).toBe(1);
    expect(result.affectedProductIds).toEqual(["product_1"]);
    expect(reviews.find((r) => r.id === "own_1")?.status).toBe(ReviewStatus.APPROVED);
    expect(reviews.find((r) => r.id === "foreign_1")?.status).toBe(ReviewStatus.PENDING);
  });

  it("only deletes ids that belong to the calling store, silently skipping the rest", async () => {
    seedReview({ id: "own_1", storeId: "store_1", productId: "product_1" });
    seedReview({ id: "foreign_1", storeId: "store_2", productId: "product_2" });

    const result = await bulkDeleteReviews("store_1", ["own_1", "foreign_1"]);

    expect(result.count).toBe(1);
    expect(reviews.find((r) => r.id === "own_1")?.deletedAt).not.toBeNull();
    expect(reviews.find((r) => r.id === "foreign_1")?.deletedAt).toBeNull();
  });

  it("returns a zero result when every id in the selection belongs to another store", async () => {
    seedReview({ id: "foreign_1", storeId: "store_2", productId: "product_2" });

    const result = await bulkModerateReviews("store_1", ["foreign_1"], ReviewStatus.REJECTED);
    expect(result).toEqual({ count: 0, affectedProductIds: [] });
  });
});

// The merchant reply flow end to end at the service layer: the reply is saved onto the exact
// review it was written for, timestamped, editable, and removable — and every one of those
// operations is scoped to the owning store (the cross-tenant rejections live in the isolation
// block above). What makes the reply public is Review.reply itself: every storefront read
// serializes it straight off the row (see api.reviews.tsx's loader), so a saved reply needs no
// separate publish step.
describe("merchant reply", () => {
  it("saves the reply onto the review and timestamps it", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });

    const before = Date.now();
    const replied = await replyToReview("store_1", "review_1", "Thanks for the kind words!");

    expect(replied.reply).toBe("Thanks for the kind words!");
    expect(replied.repliedAt).toBeInstanceOf(Date);
    expect(replied.repliedAt!.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("only touches the review it was written for", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });
    seedReview({ id: "review_2", storeId: "store_1", productId: "product_1" });

    await replyToReview("store_1", "review_1", "Glad it worked out.");

    expect(reviews.find((r) => r.id === "review_2")?.reply).toBeNull();
    expect(reviews.find((r) => r.id === "review_2")?.repliedAt).toBeNull();
  });

  it("trims surrounding whitespace", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });

    const replied = await replyToReview("store_1", "review_1", "   Thank you!   ");

    expect(replied.reply).toBe("Thank you!");
  });

  it("rejects an empty or whitespace-only reply", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });

    await expect(replyToReview("store_1", "review_1", "")).rejects.toThrow("Reply cannot be empty.");
    await expect(replyToReview("store_1", "review_1", "    ")).rejects.toThrow("Reply cannot be empty.");
    expect(reviews.find((r) => r.id === "review_1")?.reply).toBeNull();
  });

  it("overwrites an existing reply when the merchant edits it", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });

    await replyToReview("store_1", "review_1", "First pass.");
    const updated = await replyToReview("store_1", "review_1", "Better wording.");

    expect(updated.reply).toBe("Better wording.");
  });

  it("deleteReply clears both the reply and its timestamp", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });
    await replyToReview("store_1", "review_1", "Thanks!");

    const cleared = await deleteReply("store_1", "review_1");

    expect(cleared.reply).toBeNull();
    expect(cleared.repliedAt).toBeNull();
  });

  it("getStoreReview returns the merchant's own review, including a saved reply", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1" });
    await replyToReview("store_1", "review_1", "Appreciate the feedback.");

    const found = await getStoreReview("store_1", "review_1");

    expect(found?.id).toBe("review_1");
    expect(found?.reply).toBe("Appreciate the feedback.");
  });

  it("getStoreReview returns nothing for a soft-deleted review", async () => {
    seedReview({ id: "review_1", storeId: "store_1", productId: "product_1", deletedAt: new Date() });

    await expect(getStoreReview("store_1", "review_1")).resolves.toBeNull();
  });
});

// Verified Buyer always carries its evidence (Review.verificationSource).
describe("createReview — verification evidence", () => {
  it("refuses Verified Buyer without evidence", async () => {
    await expect(
      createReview("store_1", { productId: "product_1", rating: 5, content: "Nice", reviewerName: "Sam", verifiedPurchase: true }),
    ).rejects.toThrow("only with verification evidence");
  });

  it("records the source and order when evidence is given", async () => {
    const db = (await import("../db.server")).default as unknown as { review: { create: { mock: { calls: Array<[{ data: Record<string, unknown> }]> } } } };
    await createReview("store_1", {
      productId: "product_1",
      rating: 5,
      content: "Nice",
      reviewerName: "Sam",
      verifiedPurchase: true,
      verification: { source: "order_backed", orderId: "5001" },
    });
    const data = db.review.create.mock.calls.at(-1)![0].data;
    expect(data).toMatchObject({ verifiedPurchase: true, verificationSource: "order_backed", verifiedOrderId: "5001" });
    expect(data.verifiedAt).toBeInstanceOf(Date);
  });

  it("an unverified review records no evidence", async () => {
    const db = (await import("../db.server")).default as unknown as { review: { create: { mock: { calls: Array<[{ data: Record<string, unknown> }]> } } } };
    await createReview("store_1", { productId: "product_1", rating: 4, content: "Fine", reviewerName: "Sam" });
    const data = db.review.create.mock.calls.at(-1)![0].data;
    expect(data.verifiedPurchase).toBe(false);
    expect(data).not.toHaveProperty("verificationSource");
  });
});
