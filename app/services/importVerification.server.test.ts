import { beforeEach, describe, expect, it, vi } from "vitest";

interface FakeReview {
  id: string;
  storeId: string;
  productId: string;
  reviewerEmail: string | null;
  createdAt: Date;
  importSource: string | null;
  verifiedPurchase: boolean;
  verificationSource: string | null;
  verifiedOrderId: string | null;
  deletedAt: Date | null;
}

let reviews: FakeReview[];

vi.mock("./productGroup.server", () => ({ getGroupedProductIds: vi.fn(async (id: string) => [id]) }));
vi.mock("../db.server", () => ({
  default: {
    review: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        reviews.filter((review) => {
          if (review.storeId !== where.storeId) return false;
          if ("verifiedOrderId" in where) return review.verifiedOrderId !== null && (where.productId as { in: string[] }).in.includes(review.productId);
          return review.deletedAt === null && review.importSource !== null && !review.verifiedPurchase && review.reviewerEmail !== null;
        }),
      ),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string; storeId: string; verifiedPurchase: boolean }; data: Partial<FakeReview> }) => {
        const review = reviews.find((r) => r.id === where.id && r.storeId === where.storeId && r.verifiedPurchase === where.verifiedPurchase);
        if (!review) return { count: 0 };
        Object.assign(review, data);
        return { count: 1 };
      }),
      count: vi.fn(async () => 0),
    },
    product: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => ({ shopifyProductId: `gid://shopify/Product/${id.replace("p_", "")}` })),
      ),
    },
  },
}));

const { findOrderForImportedReview, verifyImportedReviews } = await import("./importVerification.server");

const NOW = new Date("2026-12-17T00:00:00Z");
const day = (n: number) => new Date(NOW.getTime() - n * 86400000);

function order(id: string, processedAt: Date, productIds: string[], extra: { cancelled?: boolean; voided?: boolean } = {}) {
  return { id: `gid://shopify/Order/${id}`, processedAt, cancelled: false, voided: false, productIds, ...extra };
}

describe("findOrderForImportedReview", () => {
  const product = ["gid://shopify/Product/1"];

  it("matches an order for the product placed before the review", () => {
    expect(findOrderForImportedReview([order("10", day(20), product)], product, day(10), new Set())).toEqual({ orderId: "10" });
  });

  it("refuses an order placed after the review, beyond a day's grace", () => {
    expect(findOrderForImportedReview([order("10", day(5), product)], product, day(10), new Set())).toEqual({ reason: "no_matching_order" });
    // Within a day: time-zone slack between platforms, still a match.
    expect(findOrderForImportedReview([order("11", new Date(day(10).getTime() + 3600000), product)], product, day(10), new Set())).toEqual({ orderId: "11" });
  });

  it("refuses cancelled and voided orders, and orders for other products", () => {
    const orders = [
      order("1", day(20), product, { cancelled: true }),
      order("2", day(20), product, { voided: true }),
      order("3", day(20), ["gid://shopify/Product/2"]),
    ];
    expect(findOrderForImportedReview(orders, product, day(10), new Set())).toEqual({ reason: "no_matching_order" });
  });

  it("counts an uncancelled cash-on-delivery order whatever its payment status", () => {
    // COD orders carry no special flag here: uncancelled and not voided is a real purchase.
    expect(findOrderForImportedReview([order("7", day(30), product)], product, day(10), new Set())).toEqual({ orderId: "7" });
  });

  it("uses each order for one review of a product, newest first", () => {
    const orders = [order("1", day(40), product), order("2", day(20), product)];
    expect(findOrderForImportedReview(orders, product, day(10), new Set())).toEqual({ orderId: "2" });
    expect(findOrderForImportedReview(orders, product, day(10), new Set(["2"]))).toEqual({ orderId: "1" });
    expect(findOrderForImportedReview(orders, product, day(10), new Set(["1", "2"]))).toEqual({ reason: "order_already_used" });
  });
});

describe("verifyImportedReviews", () => {
  const ordersByEmail: Record<string, unknown[]> = {};
  const admin = {
    graphql: vi.fn(async (_query: string, options?: { variables?: Record<string, unknown> }) => {
      const email = String(options?.variables?.query).replace(/^email:"|"$/g, "");
      if (email === "broken@example.com") return new Response(JSON.stringify({ errors: [{ message: "Throttled" }] }));
      return new Response(JSON.stringify({ data: { orders: { nodes: ordersByEmail[email] ?? [] } } }));
    }),
  };

  const apiOrder = (id: string, processedAt: Date, productId: string, cancelledAt: string | null = null) => ({
    id: `gid://shopify/Order/${id}`,
    processedAt: processedAt.toISOString(),
    cancelledAt,
    displayFinancialStatus: "PENDING",
    lineItems: { nodes: [{ product: { id: `gid://shopify/Product/${productId}` } }] },
  });

  const review = (id: string, email: string | null, createdAt: Date, extra: Partial<FakeReview> = {}): FakeReview => ({
    id,
    storeId: "store_1",
    productId: "p_1",
    reviewerEmail: email,
    createdAt,
    importSource: "judgeme",
    verifiedPurchase: false,
    verificationSource: null,
    verifiedOrderId: null,
    deletedAt: null,
    ...extra,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(ordersByEmail)) delete ordersByEmail[key];
  });

  it("verifies with evidence, leaves the rest unverified, and says why", async () => {
    ordersByEmail["buyer@example.com"] = [apiOrder("100", day(20), "1")];
    ordersByEmail["late@example.com"] = [apiOrder("101", day(1), "1")];
    reviews = [
      review("r1", "Buyer@Example.com", day(10)),
      review("r2", "late@example.com", day(10)),
      review("r3", "old@example.com", day(400)),
      review("r4", "broken@example.com", day(10)),
      review("r5", "buyer@example.com", day(5), { importSource: null }), // organic: never touched
      review("r6", "buyer@example.com", day(5), { storeId: "store_2" }), // another store
    ];

    const result = await verifyImportedReviews(admin, "store_1", { now: NOW });

    expect(result).toMatchObject({ totalEmails: 4, reviewsChecked: 4, verified: 1, noMatchingOrder: 2, beyondOrderWindow: 1, lookupFailed: 1, nextCursor: null });
    expect(reviews.find((r) => r.id === "r1")).toMatchObject({ verifiedPurchase: true, verificationSource: "imported_verified", verifiedOrderId: "100" });
    expect(reviews.filter((r) => r.verifiedPurchase).map((r) => r.id)).toEqual(["r1"]);
  });

  it("never lets one order verify two reviews of the same product", async () => {
    ordersByEmail["buyer@example.com"] = [apiOrder("100", day(20), "1")];
    reviews = [review("r1", "buyer@example.com", day(10)), review("r2", "buyer@example.com", day(9))];

    const result = await verifyImportedReviews(admin, "store_1", { now: NOW });

    expect(result).toMatchObject({ verified: 1, orderAlreadyUsed: 1 });
  });

  it("is idempotent: a second run finds nothing left to verify", async () => {
    ordersByEmail["buyer@example.com"] = [apiOrder("100", day(20), "1")];
    reviews = [review("r1", "buyer@example.com", day(10))];

    await verifyImportedReviews(admin, "store_1", { now: NOW });
    const again = await verifyImportedReviews(admin, "store_1", { now: NOW });

    expect(again).toMatchObject({ totalEmails: 0, reviewsChecked: 0, verified: 0 });
  });

  it("works through emails in chunks, returning a cursor until done", async () => {
    reviews = ["a", "b", "c"].map((name) => review(`r_${name}`, `${name}@example.com`, day(10)));

    const first = await verifyImportedReviews(admin, "store_1", { now: NOW, emailsPerChunk: 2 });
    expect(first).toMatchObject({ totalEmails: 3, emailsChecked: 2, nextCursor: "b@example.com" });

    const second = await verifyImportedReviews(admin, "store_1", { now: NOW, emailsPerChunk: 2, cursor: first.nextCursor });
    expect(second).toMatchObject({ totalEmails: 1, emailsChecked: 1, nextCursor: null });
  });
});
