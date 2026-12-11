// Exercises getStorefrontProductReviewPage (the Product Reviews widget's server-side paging)
// against a fake in-memory Prisma client. Its own file and fake, as review.server.video.test.ts
// is: it needs ordering, skip/take and a rating or media filter that the other fakes don't model.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewStatus } from "./review.shared";

interface FakeReview {
  id: string;
  productId: string;
  rating: number;
  status: string;
  deletedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  helpfulCount: number;
  notHelpfulCount: number;
  media: Array<{ type: string }>;
}

let reviews: FakeReview[];

function seed(index: number, overrides: Partial<FakeReview> = {}): FakeReview {
  const review: FakeReview = {
    id: `r${String(index).padStart(3, "0")}`,
    productId: "p1",
    rating: 5,
    status: ReviewStatus.APPROVED,
    deletedAt: null,
    archivedAt: null,
    // Higher index = newer.
    createdAt: new Date(Date.UTC(2026, 0, 1) + index * 60_000),
    helpfulCount: 0,
    notHelpfulCount: 0,
    media: [],
    ...overrides,
  };
  reviews.push(review);
  return review;
}

type Where = {
  productId: { in: string[] };
  deletedAt: null;
  archivedAt: null;
  status: string;
  rating?: number;
  media?: { some: object };
};

function matches(review: FakeReview, where: Where) {
  return (
    where.productId.in.includes(review.productId) &&
    review.deletedAt === null &&
    review.archivedAt === null &&
    review.status === where.status &&
    (where.rating === undefined || review.rating === where.rating) &&
    (where.media === undefined || review.media.length > 0)
  );
}

function compare(a: FakeReview, b: FakeReview, orderBy: Array<Record<string, "asc" | "desc">>) {
  for (const clause of orderBy) {
    const [field, direction] = Object.entries(clause)[0];
    const left = field === "createdAt" ? a.createdAt.getTime() : (a as unknown as Record<string, number | string>)[field];
    const right = field === "createdAt" ? b.createdAt.getTime() : (b as unknown as Record<string, number | string>)[field];
    if (left === right) continue;
    const diff = left < right ? -1 : 1;
    return direction === "asc" ? diff : -diff;
  }
  return 0;
}

vi.mock("../db.server", () => ({
  default: {
    review: {
      count: vi.fn(async ({ where }: { where: Where }) => reviews.filter((r) => matches(r, where)).length),
      findMany: vi.fn(
        async ({ where, orderBy, skip = 0, take }: { where: Where; orderBy: Array<Record<string, "asc" | "desc">>; skip?: number; take: number }) =>
          reviews
            .filter((r) => matches(r, where))
            .sort((a, b) => compare(a, b, orderBy))
            .slice(skip, skip + take),
      ),
    },
  },
}));

vi.mock("./aiSummary.server", () => ({
  maybeAutoRegenerateAiSummary: vi.fn(),
  maybeAutoRegenerateStoreAiSummary: vi.fn(),
}));

vi.mock("./permissions", () => ({
  getStorePermissions: vi.fn(async () => ({})),
  PermissionError: class extends Error {},
}));

const { getStorefrontProductReviewPage, parseStorefrontReviewFilter, parseStorefrontReviewSort } = await import(
  "./review.server"
);

const page = (options: Partial<Parameters<typeof getStorefrontProductReviewPage>[1]> = {}) =>
  getStorefrontProductReviewPage(["p1"], { sort: "recent", filter: "", offset: 0, limit: 10, ...options });

beforeEach(() => {
  reviews = [];
});

describe("getStorefrontProductReviewPage", () => {
  // The defect this replaces: only the latest 50 reviews ever reached the storefront.
  it("reaches every review, including past the old 50-review ceiling", async () => {
    for (let i = 0; i < 120; i++) seed(i);

    const seen = new Set<string>();
    let offset = 0;
    for (;;) {
      const result = await page({ offset, limit: 50 });
      result.reviews.forEach((review) => seen.add(review.id));
      offset += result.reviews.length;
      if (!result.hasMore) break;
    }

    expect(seen.size).toBe(120);
  });

  it("reports the total and whether more pages exist", async () => {
    for (let i = 0; i < 25; i++) seed(i);

    expect(await page({ limit: 10 })).toMatchObject({ total: 25, hasMore: true });
    const last = await page({ offset: 20, limit: 10 });
    expect(last.reviews).toHaveLength(5);
    expect(last.hasMore).toBe(false);
  });

  it("sorts newest first by default", async () => {
    seed(1);
    seed(2);
    expect((await page()).reviews.map((r) => r.id)).toEqual(["r002", "r001"]);
  });

  it("sorts by highest and lowest rating", async () => {
    seed(1, { rating: 3 });
    seed(2, { rating: 5 });
    seed(3, { rating: 1 });
    expect((await page({ sort: "highest" })).reviews.map((r) => r.rating)).toEqual([5, 3, 1]);
    expect((await page({ sort: "lowest" })).reviews.map((r) => r.rating)).toEqual([1, 3, 5]);
  });

  it("filters to one star rating", async () => {
    seed(1, { rating: 2 });
    seed(2, { rating: 5 });
    const result = await page({ filter: "2" });
    expect(result.reviews.map((r) => r.id)).toEqual(["r001"]);
    expect(result.total).toBe(1);
  });

  it("filters to reviews with photos or video", async () => {
    seed(1, { media: [{ type: "IMAGE" }] });
    seed(2);
    expect((await page({ filter: "media" })).reviews.map((r) => r.id)).toEqual(["r001"]);
  });

  it("never returns unpublished, archived or deleted reviews", async () => {
    seed(1);
    seed(2, { status: ReviewStatus.PENDING });
    seed(3, { archivedAt: new Date() });
    seed(4, { deletedAt: new Date() });
    expect((await page()).reviews.map((r) => r.id)).toEqual(["r001"]);
  });

  it("ranks most helpful first", async () => {
    seed(1, { helpfulCount: 0 });
    seed(2, { helpfulCount: 12 });
    expect((await page({ sort: "helpful" })).reviews[0].id).toBe("r002");
  });

  it("caps a page at 50 however many are asked for", async () => {
    for (let i = 0; i < 80; i++) seed(i);
    expect((await page({ limit: 500 })).reviews).toHaveLength(50);
  });
});

describe("parsing the widget's query", () => {
  it("accepts only known sorts and filters", () => {
    expect(parseStorefrontReviewSort("lowest")).toBe("lowest");
    expect(parseStorefrontReviewSort("rating desc; drop")).toBe("recent");
    expect(parseStorefrontReviewFilter("4")).toBe("4");
    expect(parseStorefrontReviewFilter("media")).toBe("media");
    expect(parseStorefrontReviewFilter("6")).toBe("");
    expect(parseStorefrontReviewFilter(null)).toBe("");
  });
});
