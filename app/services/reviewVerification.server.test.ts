import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.SHOPIFY_API_SECRET ||= "test-secret-for-review-confirmation";

interface FakeReview {
  id: string;
  storeId: string;
  productId: string;
  rating: number;
  title: string | null;
  content: string;
  status: string;
  reviewerEmail: string | null;
  verifiedPurchase: boolean;
  verificationSource: string | null;
  verifiedOrderId: string | null;
  emailConfirmedAt: Date | null;
  moderationStatus: string | null;
  deletedAt: Date | null;
  store: { domain: string | null };
}

let reviews: FakeReview[];
let orders: Array<{ id: string; cancelledAt: string | null; lineItems: { nodes: Array<{ product: { id: string } | null }> } }>;
let shopifyFails = false;
const approved: string[] = [];
let rulesApprove = true;

vi.mock("../db.server", () => ({
  default: {
    review: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => reviews.find((review) => review.id === where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeReview> }) => {
        const review = reviews.find((r) => r.id === where.id)!;
        Object.assign(review, data);
        return review;
      }),
      count: vi.fn(
        async ({ where }: { where: { storeId: string; productId: { in: string[] }; verifiedOrderId: string; id: { not: string } } }) =>
          reviews.filter(
            (r) =>
              r.storeId === where.storeId &&
              where.productId.in.includes(r.productId) &&
              r.verifiedOrderId === where.verifiedOrderId &&
              r.id !== where.id.not,
          ).length,
      ),
    },
    product: {
      findMany: vi.fn(async () => [{ shopifyProductId: "gid://shopify/Product/111" }]),
    },
  },
}));

vi.mock("./productGroup.server", () => ({ getGroupedProductIds: vi.fn(async (id: string) => [id]) }));
vi.mock("./moderationRules.server", () => ({
  getModerationSettings: vi.fn(async () => ({})),
  evaluateReview: vi.fn((_settings: unknown, input: { verifiedPurchase: boolean }) => ({
    autoApprove: rulesApprove && input.verifiedPurchase,
    moderationStatus: null,
    moderationReason: null,
  })),
}));
vi.mock("./review.server", () => ({
  approveReview: vi.fn(async (_storeId: string, id: string) => {
    approved.push(id);
  }),
}));
vi.mock("./emailSuppression.server", () => ({ emailSuppressionService: { isSuppressed: vi.fn(async () => false) } }));
vi.mock("../shopify.server", () => ({
  unauthenticated: {
    admin: vi.fn(async () => ({
      admin: {
        graphql: vi.fn(async () => {
          if (shopifyFails) throw new Error("Shopify unreachable");
          return { json: async () => ({ data: { orders: { nodes: orders } } }) };
        }),
      },
    })),
  },
}));

const {
  confirmReviewEmail,
  findMatchingOrder,
  generateConfirmationToken,
  verifyConfirmationToken,
  shouldRequestConfirmation,
  buildReviewConfirmationUrl,
} = await import("./reviewVerification.server");

function seed(overrides: Partial<FakeReview> = {}): FakeReview {
  const review: FakeReview = {
    id: "rev_1",
    storeId: "store_1",
    productId: "prod_1",
    rating: 5,
    title: null,
    content: "Lovely",
    status: "PENDING",
    reviewerEmail: "sam@example.com",
    verifiedPurchase: false,
    verificationSource: null,
    verifiedOrderId: null,
    emailConfirmedAt: null,
    moderationStatus: "awaiting_confirmation",
    deletedAt: null,
    store: { domain: "verve.myshopify.com" },
    ...overrides,
  };
  reviews.push(review);
  return review;
}

const order = (id: string, productIds: string[], cancelled = false) => ({
  id: `gid://shopify/Order/${id}`,
  cancelledAt: cancelled ? "2026-12-01T00:00:00Z" : null,
  lineItems: { nodes: productIds.map((productId) => ({ product: { id: productId } })) },
});

beforeEach(() => {
  reviews = [];
  orders = [];
  shopifyFails = false;
  rulesApprove = true;
  approved.length = 0;
});

describe("confirmation tokens", () => {
  it("accept only the token for that review and address, case-insensitively", () => {
    const token = generateConfirmationToken("rev_1", "Sam@Example.com");
    expect(verifyConfirmationToken("rev_1", "sam@example.com", token)).toBe(true);
    expect(verifyConfirmationToken("rev_2", "sam@example.com", token)).toBe(false);
    expect(verifyConfirmationToken("rev_1", "other@example.com", token)).toBe(false);
    expect(verifyConfirmationToken("rev_1", "sam@example.com", "short")).toBe(false);
  });

  it("are carried in a link to the confirmation page", () => {
    expect(buildReviewConfirmationUrl("rev_1", "sam@example.com")).toMatch(/\/confirm-review\?review=rev_1&token=[0-9a-f]{64}$/);
  });
});

describe("shouldRequestConfirmation", () => {
  it("only with an email, and only when the policy or the setting asks for it", () => {
    expect(shouldRequestConfirmation("confirmed_buyers", false, "a@b.test")).toBe(true);
    expect(shouldRequestConfirmation("everyone", true, "a@b.test")).toBe(true);
    expect(shouldRequestConfirmation("everyone", false, "a@b.test")).toBe(false);
    expect(shouldRequestConfirmation("everyone", true, null)).toBe(false);
  });
});

describe("findMatchingOrder", () => {
  it("returns the newest uncancelled order containing the product", () => {
    const summaries = [
      { id: "gid://shopify/Order/3", cancelled: true, productIds: ["gid://shopify/Product/111"] },
      { id: "gid://shopify/Order/2", cancelled: false, productIds: ["gid://shopify/Product/222"] },
      { id: "gid://shopify/Order/1", cancelled: false, productIds: ["gid://shopify/Product/111"] },
    ];
    expect(findMatchingOrder(summaries, ["111"])).toBe("1");
    expect(findMatchingOrder(summaries, ["999"])).toBeNull();
  });
});

describe("confirmReviewEmail", () => {
  const confirm = (review: FakeReview, token = generateConfirmationToken(review.id, review.reviewerEmail!)) =>
    confirmReviewEmail(review.id, token);

  it("verifies a review whose confirmed address has an order for the product, and records the evidence", async () => {
    const review = seed();
    orders = [order("5001", ["gid://shopify/Product/111"])];

    expect(await confirm(review)).toBe("verified");
    expect(review).toMatchObject({ verifiedPurchase: true, verificationSource: "email_confirmed", verifiedOrderId: "5001" });
    expect(review.emailConfirmedAt).toBeInstanceOf(Date);
  });

  it("publishes a review held only for confirmation when the store's rules would publish a verified review", async () => {
    const review = seed();
    orders = [order("5001", ["gid://shopify/Product/111"])];
    await confirm(review);
    expect(approved).toEqual(["rev_1"]);
  });

  it("leaves it for the merchant when the rules would not publish it", async () => {
    rulesApprove = false;
    const review = seed();
    orders = [order("5001", ["gid://shopify/Product/111"])];
    await confirm(review);
    expect(approved).toEqual([]);
  });

  it("records the confirmation but does not verify when no order contains the product", async () => {
    const review = seed();
    orders = [order("5001", ["gid://shopify/Product/999"])];
    expect(await confirm(review)).toBe("confirmed");
    expect(review.verifiedPurchase).toBe(false);
    expect(review.emailConfirmedAt).toBeInstanceOf(Date);
  });

  it("does not verify from a cancelled order", async () => {
    const review = seed();
    orders = [order("5001", ["gid://shopify/Product/111"], true)];
    expect(await confirm(review)).toBe("confirmed");
  });

  it("lets one purchase verify only one review of the product", async () => {
    seed({ id: "rev_0", verifiedPurchase: true, verificationSource: "order_backed", verifiedOrderId: "5001", status: "APPROVED", moderationStatus: null });
    const review = seed();
    orders = [order("5001", ["gid://shopify/Product/111"])];
    expect(await confirm(review)).toBe("order_already_used");
    expect(review.verifiedPurchase).toBe(false);
  });

  it("rejects a wrong token without touching the review", async () => {
    const review = seed();
    expect(await confirm(review, "0".repeat(64))).toBe("invalid");
    expect(review.emailConfirmedAt).toBeNull();
  });

  it("reports Shopify being unreachable without verifying", async () => {
    shopifyFails = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const review = seed();
    expect(await confirm(review)).toBe("unavailable");
    expect(review.verifiedPurchase).toBe(false);
  });

  it("never changes a review that is already verified", async () => {
    const review = seed({ verifiedPurchase: true, verificationSource: "legacy_seeded" });
    expect(await confirm(review)).toBe("already_verified");
    expect(review.verificationSource).toBe("legacy_seeded");
  });
});
