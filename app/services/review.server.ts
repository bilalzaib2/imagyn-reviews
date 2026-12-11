import type { Prisma } from "@prisma/client";
// Value import (not type-only): the VIDEO member is compared at runtime. Matches the
// convention in reviewMedia.server.ts and publicDiscovery.server.ts.
import { ReviewMediaType } from "@prisma/client";
import prisma from "../db.server";
import { maybeAutoRegenerateAiSummary, maybeAutoRegenerateStoreAiSummary } from "./aiSummary.server";
import type { VerificationSource } from "./reviewVerification.shared";
import { HelpfulVoteValue, LIVE_REVIEW, isRewardedReview, parseReviewHideReason, ReviewStatus, type ReviewHideReasonId } from "./review.shared";
import { getStorePermissions, PermissionError } from "./permissions";
import { getStoreById } from "./store.server";
import { evaluateAndIssueReward } from "./rewards.server";
import { notifyReviewCreatedFlowTrigger } from "./shopifyFlowTrigger.server";

export { HelpfulVoteValue, ReviewStatus };
export type { ReviewHideReasonId };

const RATING_MIN = 1;
const RATING_MAX = 5;

const reviewInclude = {
  product: {
    select: { id: true, name: true, handle: true, featuredImage: true },
  },
  media: {
    orderBy: { createdAt: "asc" },
  },
  // Read-only, additive — surfaces the real Review Rewards outcome (see rewards.server.ts's
  // real "issued"/"failed"/"ineligible" status strings) on the Reviews list/detail for display
  // only. Never written from here; issuance still only ever happens via evaluateAndIssueReward.
  reward: {
    select: { status: true, discountCode: true, valueType: true, value: true },
  },
} satisfies Prisma.ReviewInclude;

export type ReviewWithProduct = Prisma.ReviewGetPayload<{ include: typeof reviewInclude }>;

export interface ReviewQueryOptions {
  search?: string;
  status?: ReviewStatus;
  rating?: number;
  product?: string;
  dateFrom?: string;
  dateTo?: string;
  verifiedPurchase?: boolean;
  /** true = the Archive view, false/undefined = the working queue. */
  archived?: boolean;
  cursor?: string;
  limit?: number;
  // Admin moderation sort only — a plain DB-level ORDER BY, distinct from the storefront's
  // Wilson-score "Most Helpful" ranking (rankByHelpfulness), which needs recency weighting
  // a merchant moderation queue has no reason to apply.
  sort?: "newest" | "helpful";
}

export interface ReviewQueryResult {
  reviews: ReviewWithProduct[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
}

export interface CreateReviewInput {
  productId: string;
  rating: number;
  title?: string | null;
  content: string;
  reviewerName: string;
  reviewerEmail?: string | null;
  reviewerLocation?: string | null;
  /** Must be false, or true together with `verification`: Verified Buyer always has evidence. */
  verifiedPurchase?: boolean;
  /** The evidence for Verified Buyer. Supplying it is what makes a review verified. */
  verification?: { source: VerificationSource; orderId: string | null };
  featured?: boolean;
  photoUrls?: string | null;
  // Both are for reviewImportExport.server.ts's CSV import: preserving a review's original
  // date (rather than backdating everything to "now") and auto-approving migrated reviews
  // (already vetted on the platform they're coming from) instead of forcing them through
  // moderation again. Neither is settable by a customer-facing submission path.
  createdAt?: Date;
  autoApprove?: boolean;
  // Set by the calling route's moderationRules.server.ts's evaluateReview() for genuine
  // customer submissions (api.reviews.tsx, r.$token.tsx) — null for every other caller
  // (manual admin creation, CSV import), which never ran through Moderation Rules at all.
  moderationStatus?: string | null;
  moderationReason?: string | null;
  // Both for reviewImportExport.server.ts's CSV import, same as createdAt/autoApprove above —
  // never set by a customer-facing submission path. externalId is the review's stable ID on
  // its source platform (Judge.me's `metaobject_handle`), used for idempotent re-import
  // duplicate detection; reply/repliedAt preserve a merchant's existing reply from the
  // platform being migrated from, rather than losing it on import.
  externalId?: string | null;
  reply?: string | null;
  repliedAt?: Date | null;
  // Set only by reviewImportExport.server.ts's CSV import — importing years of historical
  // reviews from another platform should never fire thousands of "new review" Flow runs for a
  // merchant's own workflow. Every genuine creation path (storefront submission, review-link
  // token, manual admin creation) leaves this unset and fires normally.
  skipFlowTrigger?: boolean;
  // Migration provenance — set only by reviewImportExport.server.ts, both null for every
  // genuine creation path. See docs/IMPORT_VERIFICATION_POLICY.md.
  importSource?: string | null;
  importBatchId?: string | null;
  // The SOURCE PLATFORM's own verified-purchase claim/inference, kept purely for audit — NEVER
  // a substitute for `verifiedPurchase` itself, which importers must always pass `false` (see
  // reviewImportExport.server.ts's importRow and docs/IMPORT_VERIFICATION_POLICY.md for why).
  sourceVerified?: boolean | null;
}

// What a merchant may change after a review exists. Deliberately excludes the rating, the
// reviewer's name and the verified-purchase flag: those are the customer's own statement and
// the app's own evidence, and a store that could rewrite them could manufacture or soften
// reviews. Verified Buyer is decided only where a review is created from an order-linked
// request (r.$token.tsx); no edit path can set or clear it.
export interface UpdateReviewInput {
  productId?: string;
  title?: string | null;
  content?: string;
  reviewerEmail?: string | null;
  reviewerLocation?: string | null;
  featured?: boolean;
  photoUrls?: string | null;
}

// Server-side ceilings for every path that writes review text. The forms cap what a person
// types; these stop a hand-made POST from storing megabytes of text. Generous on purpose:
// Judge.me's limits are 5,000 (body) and 100 (title), so a review migrated from it always fits.
export const REVIEW_CONTENT_MAX_LENGTH = 10_000;
export const REVIEW_TITLE_MAX_LENGTH = 200;
export const REVIEWER_NAME_MAX_LENGTH = 100;

function validateReviewInput(input: { rating: number; content: string; reviewerName: string; title?: string | null }) {
  if (!Number.isInteger(input.rating) || input.rating < RATING_MIN || input.rating > RATING_MAX) {
    throw new Error("Rating must be a whole number between 1 and 5.");
  }

  if (input.content && input.content.trim().length > REVIEW_CONTENT_MAX_LENGTH) {
    throw new Error(`Review content can be at most ${REVIEW_CONTENT_MAX_LENGTH.toLocaleString("en-US")} characters.`);
  }

  if (input.title && input.title.trim().length > REVIEW_TITLE_MAX_LENGTH) {
    throw new Error(`Review title can be at most ${REVIEW_TITLE_MAX_LENGTH} characters.`);
  }

  if (input.reviewerName && input.reviewerName.trim().length > REVIEWER_NAME_MAX_LENGTH) {
    throw new Error(`Reviewer name can be at most ${REVIEWER_NAME_MAX_LENGTH} characters.`);
  }

  if (!input.reviewerName || input.reviewerName.trim().length === 0) {
    throw new Error("Reviewer name is required.");
  }

  if (!input.content || input.content.trim().length === 0) {
    throw new Error("Review content is required.");
  }
}

// storeId is required and checked in the same query, not as a follow-up comparison — a
// cross-tenant id must produce the exact same "not found" outcome a genuinely-missing id
// would, so a caller can never distinguish "doesn't exist" from "isn't yours". Same
// ownership-check convention widget.server.ts/appearance.server.ts already use.

async function requireReview(storeId: string, id: string) {
  const existing = await prisma.review.findFirst({ where: { id, storeId, deletedAt: null } });

  if (!existing) {
    throw new Error("Review not found.");
  }

  return existing;
}

// Recalculates a product's denormalized PUBLIC rating: the five Product columns
// (averageRating, totalReviews, ratingNCount) that describe what a shopper sees.
//
// "Public" means approved as well as live. LIVE_REVIEW excludes deleted and archived reviews
// but says nothing about moderation status, and until 2026-11-10 that was the whole filter —
// so these columns counted pending and rejected reviews too.
//
// It went unnoticed because no public reader trusts these columns: the storefront, the batch
// summary endpoint and the JSON-LD sync each compute their own approved-only figure (see
// getPublicReviewSummary / getPublicReviewSummaryBatch). The merchant's own product detail
// page is the one place that reads them directly, which is where it showed: a merchant who
// rejected a one-star review as spam still saw it dragging down the average on their product
// page, next to a rating breakdown counting it, and the figure never matched their storefront.
//
// archiveReview's comment states the intent plainly — a review being archived means "the
// review just left the public set, so the product's totals are now wrong". A rejected review
// has left the public set in exactly the same sense.
export async function recalculateProductStats(productId: string) {
  const publicScope = { productId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED };

  const [totalReviews, aggregate, ratingGroups] = await Promise.all([
    prisma.review.count({ where: publicScope }),
    prisma.review.aggregate({
      where: publicScope,
      _avg: { rating: true },
    }),
    prisma.review.groupBy({
      by: ["rating"],
      where: publicScope,
      _count: { rating: true },
    }),
  ]);

  const countByRating = new Map(ratingGroups.map((group) => [group.rating, group._count.rating]));

  return prisma.product.update({
    where: { id: productId },
    data: {
      totalReviews,
      averageRating: Number((aggregate._avg.rating ?? 0).toFixed(1)),
      rating5Count: countByRating.get(5) ?? 0,
      rating4Count: countByRating.get(4) ?? 0,
      rating3Count: countByRating.get(3) ?? 0,
      rating2Count: countByRating.get(2) ?? 0,
      rating1Count: countByRating.get(1) ?? 0,
    },
  });
}

/** The filter clause behind both the review list and its per-status counts.
 *
 *  Extracted so the two cannot drift: a count that applied a different set of filters from
 *  the table it labels would be worse than no count at all. */
function buildReviewWhere(
  baseWhere: Prisma.ReviewWhereInput,
  options: ReviewQueryOptions = {},
): Prisma.ReviewWhereInput {
  return {
    ...baseWhere,
    deletedAt: null,
    // The Archive is a separate view, not a filter the main list blends in: archived reviews
    // are out of the working queue by default and shown only when explicitly asked for.
    archivedAt: options.archived ? { not: null } : null,
    ...(options.status ? { status: options.status } : {}),
    ...(options.rating != null ? { rating: options.rating } : {}),
    ...(options.verifiedPurchase != null ? { verifiedPurchase: options.verifiedPurchase } : {}),
    ...(options.dateFrom || options.dateTo
      ? {
          createdAt: {
            ...(options.dateFrom ? { gte: new Date(options.dateFrom) } : {}),
            ...(options.dateTo ? { lte: new Date(`${options.dateTo}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
    ...(options.search
      ? {
          OR: [
            { title: { contains: options.search } },
            { content: { contains: options.search } },
            { reviewerName: { contains: options.search } },
          ],
        }
      : {}),
    ...(options.product ? { product: { name: { contains: options.product } } } : {}),
  };
}

async function queryReviews(
  baseWhere: Prisma.ReviewWhereInput,
  options: ReviewQueryOptions = {},
): Promise<ReviewQueryResult> {
  const limit = options.limit ?? 20;
  const where = buildReviewWhere(baseWhere, options);

  const orderBy: Prisma.ReviewOrderByWithRelationInput[] =
    options.sort === "helpful"
      ? [{ helpfulCount: "desc" }, { createdAt: "desc" }, { id: "desc" }]
      : [{ createdAt: "desc" }, { id: "desc" }];

  const [totalCount, reviews] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      include: reviewInclude,
      orderBy,
      take: limit + 1,
      ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
    }),
  ]);

  const hasMore = reviews.length > limit;
  const pagedReviews = hasMore ? reviews.slice(0, limit) : reviews;

  return {
    reviews: pagedReviews,
    nextCursor: hasMore && pagedReviews.length > 0 ? pagedReviews[pagedReviews.length - 1].id : null,
    hasMore,
    totalCount,
  };
}

export async function getStoreReviews(storeId: string, options: ReviewQueryOptions = {}) {
  return queryReviews({ storeId }, options);
}

/** How many reviews sit behind each status tab, for the counts beside their labels. */
export interface ReviewStatusCounts {
  all: number;
  /** Reviews in the Archive view. Counted separately because archived rows are excluded from
   *  every other figure here — `all` is the size of the working queue, not of the table. */
  archived: number;
  [ReviewStatus.PENDING]: number;
  [ReviewStatus.APPROVED]: number;
  [ReviewStatus.REJECTED]: number;
}

/** Per-status counts for the Reviews screen's status tabs.
 *
 *  `status` is deliberately dropped from the options: a tab's count answers "how many will I
 *  see if I click this", so filtering it by the tab that happens to be selected would make
 *  every tab but the active one read zero. Every OTHER filter is kept, so searching narrows
 *  the counts in step with the table — which is the only way the two stay honest together.
 *
 *  One grouped query, not four counts. */
export async function getStoreReviewStatusCounts(
  storeId: string,
  options: ReviewQueryOptions = {},
): Promise<ReviewStatusCounts> {
  const where = buildReviewWhere({ storeId }, { ...options, status: undefined });

  const [grouped, archived] = await Promise.all([
    prisma.review.groupBy({ by: ["status"], where, _count: { _all: true } }),
    // Same filters, opposite archive scope.
    prisma.review.count({ where: buildReviewWhere({ storeId }, { ...options, status: undefined, archived: true }) }),
  ]);

  const counts: ReviewStatusCounts = {
    all: 0,
    archived,
    [ReviewStatus.PENDING]: 0,
    [ReviewStatus.APPROVED]: 0,
    [ReviewStatus.REJECTED]: 0,
  };

  for (const row of grouped) {
    const total = row._count._all;
    counts.all += total;
    if (row.status === ReviewStatus.PENDING) counts[ReviewStatus.PENDING] = total;
    else if (row.status === ReviewStatus.APPROVED) counts[ReviewStatus.APPROVED] = total;
    else if (row.status === ReviewStatus.REJECTED) counts[ReviewStatus.REJECTED] = total;
  }

  return counts;
}

// Accepts either a single product id (every pre-existing caller) or an array — the array form
// is for a grouped product's storefront-facing review list (see productGroup.server.ts's
// getGroupedProductIds), where reviews left on any product in the group should appear together.
export async function getProductReviews(productId: string | string[], options: ReviewQueryOptions = {}) {
  return queryReviews(Array.isArray(productId) ? { productId: { in: productId } } : { productId }, options);
}

export interface FeaturedReview {
  id: string;
  reviewerName: string;
  verifiedPurchase: boolean;
  /** Earned a Review Reward; shown to shoppers (see isRewardedReview). */
  rewarded: boolean;
  rating: number;
  title: string | null;
  content: string;
  createdAt: Date;
  product: { id: string; name: string; handle: string | null; featuredImage: string | null };
  media: Array<{
    id: string;
    type: string;
    url: string;
    thumbnailUrl: string | null;
    width: number | null;
    height: number | null;
  }>;
}

// Store-wide (cross-product), public-facing read for the Review Carousel widget — real
// approved reviews only, never fabricated. Merchant-curated `featured: true` reviews lead
// (most recent first); if that alone doesn't fill the requested count, backfills with the
// store's best real reviews rather than leaving the carousel sparse or empty just because
// nothing's been flagged featured yet. The backfill itself is media-aware: this widget is a
// photo/video showcase (STOREFRONT_DESIGN_SYSTEM.md's media-first card treatment), so reviews
// that actually have photos or videos are pulled first (by helpful count, then recency), and
// only once those are exhausted does it fall back to text-only reviews — otherwise a store
// with plenty of real photo reviews could still end up with an all-text carousel just because
// none of those photo reviews happened to be marked featured. Each backfill stage only runs
// when actually needed, and explicitly excludes ids already chosen so nothing is duplicated.
export async function getFeaturedReviews(storeId: string, limit = 12): Promise<FeaturedReview[]> {
  const baseWhere = { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED } as const;

  const featured = await prisma.review.findMany({
    where: { ...baseWhere, featured: true },
    include: reviewInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });

  let combined = featured;

  if (combined.length < limit) {
    const withMedia = await prisma.review.findMany({
      where: { ...baseWhere, id: { notIn: combined.map((review) => review.id) }, media: { some: {} } },
      include: reviewInclude,
      orderBy: [{ helpfulCount: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: limit - combined.length,
    });
    combined = [...combined, ...withMedia];
  }

  if (combined.length < limit) {
    const backfill = await prisma.review.findMany({
      where: { ...baseWhere, id: { notIn: combined.map((review) => review.id) } },
      include: reviewInclude,
      orderBy: [{ helpfulCount: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: limit - combined.length,
    });
    combined = [...combined, ...backfill];
  }

  return combined.map((review) => ({
    id: review.id,
    reviewerName: review.reviewerName,
    verifiedPurchase: review.verifiedPurchase,
    rewarded: isRewardedReview(review),
    rating: review.rating,
    title: review.title,
    content: review.content,
    createdAt: review.createdAt,
    product: {
      id: review.product.id,
      name: review.product.name,
      handle: review.product.handle,
      featuredImage: review.product.featuredImage,
    },
    media: review.media.map((item) => ({
      id: item.id,
      type: item.type,
      url: item.url,
      thumbnailUrl: item.thumbnailUrl,
      width: item.width,
      height: item.height,
    })),
  }));
}

// Store-wide, public-facing read for the Video Reviews Carousel widget (Pro — see
// permissions.ts's canUseVideoReviewsCarousel and api.reviews.video-carousel.tsx, which is
// where the entitlement is actually enforced; this function is plan-agnostic and simply
// answers "which real reviews have a playable video").
//
// Differs from getFeaturedReviews in one important way: there is NO backfill. A video
// carousel with no video in it is not a video carousel, so a store with too few video
// reviews gets a short carousel (or the block's empty state) rather than being padded with
// photo or text-only reviews. Returning fewer rows than asked for is the correct answer.
//
// Only APPROVED, non-deleted reviews with at least one VIDEO media row are eligible, and the
// returned `media` array is filtered down to the video entries only — a review's photos are
// not this widget's subject and shipping them would just bloat the storefront payload.
export async function getVideoReviews(storeId: string, limit = 12): Promise<FeaturedReview[]> {
  const rows = await prisma.review.findMany({
    where: {
      storeId,
      // LIVE_REVIEW, like every other public read: an archived review is off the storefront
      // even while its status stays APPROVED.
      ...LIVE_REVIEW,
      status: ReviewStatus.APPROVED,
      media: { some: { type: ReviewMediaType.VIDEO } },
    },
    include: reviewInclude,
    // Merchant-curated picks lead, then the reviews real shoppers found most useful, then
    // recency — the same ordering intent as the Review Carousel, minus the backfill stages.
    orderBy: [{ featured: "desc" }, { helpfulCount: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });

  return rows.map((review) => ({
    id: review.id,
    reviewerName: review.reviewerName,
    verifiedPurchase: review.verifiedPurchase,
    rewarded: isRewardedReview(review),
    rating: review.rating,
    title: review.title,
    content: review.content,
    createdAt: review.createdAt,
    product: {
      id: review.product.id,
      name: review.product.name,
      handle: review.product.handle,
      featuredImage: review.product.featuredImage,
    },
    media: review.media
      .filter((item) => item.type === ReviewMediaType.VIDEO)
      .map((item) => ({
        id: item.id,
        type: item.type,
        url: item.url,
        thumbnailUrl: item.thumbnailUrl,
        width: item.width,
        height: item.height,
      })),
  }));
}

export interface StoreReviewStats {
  totalReviews: number;
  publishedReviews: number;
  pendingReviews: number;
  averageRating: number;
  recentReviews: ReviewWithProduct[];
  // Moderation Rules automation metrics (see app/services/moderationRules.server.ts).
  autoPublishedToday: number;
  heldByRules: number;
  // Dashboard "Trust Overview"/"Rating distribution" — scoped to APPROVED, non-deleted
  // reviews (same scope as averageRating/getPublicReviewSummary), since these describe what
  // shoppers actually see, not the merchant's full internal moderation queue.
  verifiedReviews: number;
  ratingCounts: { 5: number; 4: number; 3: number; 2: number; 1: number };
}

// Store-wide dashboard stats, queried directly off the Review table with the same
// deletedAt/status scoping every other review query in this file already uses — there is
// no separate cached counter anywhere (Product.totalReviews/rating*Count are per-product
// aggregates written by recalculateProductStats — APPROVED-only since 2026-11-10, though a
// product whose reviews have not changed since still holds its older all-status count — and
// were never status-broken-down, so they can't answer "how many are pending" at all).
// averageRating is computed from APPROVED reviews only, matching what getPublicReviewSummary
// shows on the storefront — the dashboard's number and the storefront's number are always
// the same query shape, just aggregated store-wide instead of per-product.
export async function getStoreReviewStats(storeId: string, options: { recentLimit?: number } = {}): Promise<StoreReviewStats> {
  const recentLimit = options.recentLimit ?? 5;

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [
    totalReviews,
    statusGroups,
    approvedAggregate,
    recentReviews,
    autoPublishedToday,
    heldByRules,
    verifiedReviews,
    ratingGroups,
  ] = await Promise.all([
    prisma.review.count({ where: { storeId, ...LIVE_REVIEW } }),
    prisma.review.groupBy({
      by: ["status"],
      where: { storeId, ...LIVE_REVIEW },
      _count: { status: true },
    }),
    prisma.review.aggregate({
      where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
      _avg: { rating: true },
    }),
    prisma.review.findMany({
      where: { storeId, ...LIVE_REVIEW },
      include: reviewInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: recentLimit,
    }),
    // "Today" set once, at creation, by moderationRules.server.ts's evaluateReview — a
    // review can only ever be auto-published at the moment it's submitted.
    prisma.review.count({
      where: { storeId, ...LIVE_REVIEW, moderationStatus: "auto_approved", createdAt: { gte: startOfToday } },
    }),
    // Still-pending reviews a Moderation Rule held — distinct from pendingReviews below,
    // which also includes ordinary manually-created/imported reviews Moderation Rules
    // never touched.
    prisma.review.count({
      where: { storeId, ...LIVE_REVIEW, moderationStatus: "held", status: ReviewStatus.PENDING },
    }),
    prisma.review.count({
      where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED, verifiedPurchase: true },
    }),
    prisma.review.groupBy({
      by: ["rating"],
      where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
      _count: { rating: true },
    }),
  ]);

  const countByStatus = new Map(statusGroups.map((group) => [group.status, group._count.status]));
  const countByRating = new Map(ratingGroups.map((group) => [group.rating, group._count.rating]));
  const publishedReviews = countByStatus.get(ReviewStatus.APPROVED) ?? 0;

  return {
    totalReviews,
    publishedReviews,
    pendingReviews: countByStatus.get(ReviewStatus.PENDING) ?? 0,
    averageRating: Number((approvedAggregate._avg.rating ?? 0).toFixed(1)),
    recentReviews,
    autoPublishedToday,
    heldByRules,
    verifiedReviews,
    ratingCounts: {
      5: countByRating.get(5) ?? 0,
      4: countByRating.get(4) ?? 0,
      3: countByRating.get(3) ?? 0,
      2: countByRating.get(2) ?? 0,
      1: countByRating.get(1) ?? 0,
    },
  };
}

export interface CustomerReviewStats {
  reviewCount: number;
  averageRating: number | null;
  mostRecent: {
    rating: number;
    title: string | null;
    productTitle: string | null;
    status: string;
    createdAt: Date;
  } | null;
}

// Backs the Customer Detail Admin Block extension (see
// extensions/customer-reviews-admin-block) — a merchant looking at a customer in Shopify
// Admin sees that customer's real review history at this store, matched by email since
// Review has no direct Shopify customer id column (a review can be genuinely anonymous/
// guest, or imported from another platform with no linked Shopify account at all).
// Case-insensitive: a review's reviewerEmail is merchant/customer-submitted free text, not
// guaranteed to match Shopify's own stored casing for the same address.
export async function getCustomerReviewStatsByEmail(storeId: string, email: string): Promise<CustomerReviewStats> {
  const where = { storeId, ...LIVE_REVIEW, reviewerEmail: { equals: email, mode: "insensitive" as const } };

  const [reviewCount, aggregate, mostRecent] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.aggregate({ where, _avg: { rating: true } }),
    prisma.review.findFirst({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { rating: true, title: true, productTitle: true, status: true, createdAt: true },
    }),
  ]);

  return {
    reviewCount,
    averageRating: aggregate._avg.rating !== null ? Number(aggregate._avg.rating.toFixed(1)) : null,
    mostRecent,
  };
}

export interface PublicReviewSummary {
  averageRating: number;
  totalReviews: number;
  // Optional: only getPublicReviewSummary (single-product, Review Summary widget) computes
  // the per-star breakdown. getPublicReviewSummaryBatch (collection/search badge grids)
  // doesn't need it, so it isn't required there.
  ratingCounts?: { 1: number; 2: number; 3: number; 4: number; 5: number };
}

// Scoped to APPROVED + non-deleted only, independent of recalculateProductStats (which
// intentionally counts every status for internal merchant reporting, and whose stored
// Product.rating5Count..rating1Count therefore can't be reused here — they'd leak
// pending/rejected counts into a public response). Used for public, unauthenticated
// storefront display, where pending/rejected reviews must never surface. Accepts either a
// single product id or an array — see getProductReviews's own comment on the grouped-product
// case this exists for.
export async function getPublicReviewSummary(productId: string | string[]): Promise<PublicReviewSummary> {
  const productWhere = Array.isArray(productId) ? { productId: { in: productId } } : { productId };

  const [totalReviews, aggregate, ratingGroups] = await Promise.all([
    prisma.review.count({ where: { ...productWhere, ...LIVE_REVIEW, status: ReviewStatus.APPROVED } }),
    prisma.review.aggregate({
      where: { ...productWhere, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
      _avg: { rating: true },
    }),
    prisma.review.groupBy({
      by: ["rating"],
      where: { ...productWhere, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
      _count: { rating: true },
    }),
  ]);

  const countByRating = new Map(ratingGroups.map((group) => [group.rating, group._count.rating]));

  return {
    averageRating: Number((aggregate._avg.rating ?? 0).toFixed(1)),
    totalReviews,
    ratingCounts: {
      5: countByRating.get(5) ?? 0,
      4: countByRating.get(4) ?? 0,
      3: countByRating.get(3) ?? 0,
      2: countByRating.get(2) ?? 0,
      1: countByRating.get(1) ?? 0,
    },
  };
}

// Store-wide counterpart of getPublicReviewSummary — same query shape (APPROVED + non-deleted
// only), scoped by storeId instead of productId. Backs the Store Reviews storefront widget's
// overall-rating hero and star distribution (see api.reviews.store.tsx) — a genuine rollup of
// this store's real product reviews, not a separate "store review" entity (no such concept
// exists in the schema, and none is introduced here).
export async function getPublicStoreReviewSummary(storeId: string): Promise<PublicReviewSummary> {
  const [totalReviews, aggregate, ratingGroups] = await Promise.all([
    prisma.review.count({ where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED } }),
    prisma.review.aggregate({
      where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
      _avg: { rating: true },
    }),
    prisma.review.groupBy({
      by: ["rating"],
      where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
      _count: { rating: true },
    }),
  ]);

  const countByRating = new Map(ratingGroups.map((group) => [group.rating, group._count.rating]));

  return {
    averageRating: Number((aggregate._avg.rating ?? 0).toFixed(1)),
    totalReviews,
    ratingCounts: {
      5: countByRating.get(5) ?? 0,
      4: countByRating.get(4) ?? 0,
      3: countByRating.get(3) ?? 0,
      2: countByRating.get(2) ?? 0,
      1: countByRating.get(1) ?? 0,
    },
  };
}

// Batched counterpart of getPublicReviewSummary — one groupBy query for many products
// instead of N queries, for rendering rating badges across a collection/search grid.
export async function getPublicReviewSummaryBatch(
  productIds: string[],
): Promise<Record<string, PublicReviewSummary>> {
  const summaries: Record<string, PublicReviewSummary> = {};

  if (productIds.length === 0) {
    return summaries;
  }

  const groups = await prisma.review.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
    _avg: { rating: true },
    _count: { rating: true },
  });

  for (const group of groups) {
    summaries[group.productId] = {
      averageRating: Number((group._avg.rating ?? 0).toFixed(1)),
      totalReviews: group._count.rating,
    };
  }

  return summaries;
}

export async function getReview(id: string) {
  return prisma.review.findFirst({
    where: { id, deletedAt: null },
    include: reviewInclude,
  });
}

// Store-scoped single-review read, returning the exact same shape as getStoreReviews' own
// rows (ReviewWithProduct) so a caller can drop the result straight into that list. Added for
// the Reviews page's deep-link entry point (`/app/reviews?review=<id>`, the destination of the
// merchant's new-review notification email) — a review linked from an email is very often not
// on page one of the current filter, or is filtered out of it entirely.
//
// storeId is part of the lookup rather than a follow-up comparison, matching requireReview's
// convention above: a cross-tenant id produces the same "not found" a bogus id would, so the
// deep link can never be used to pull another store's review into this store's admin.
export async function getStoreReview(storeId: string, id: string): Promise<ReviewWithProduct | null> {
  return prisma.review.findFirst({
    where: { id, storeId, deletedAt: null },
    include: reviewInclude,
  });
}

// storeId is the caller's already-authenticated store, never derived from the client-supplied
// productId — the product lookup below is scoped to it, so a productId belonging to another
// store resolves to "not found" instead of silently creating a review under the wrong tenant
// (or worse, letting the caller's review get attributed to a store it doesn't own).
export async function createReview(storeId: string, data: CreateReviewInput) {
  const product = await prisma.product.findFirst({
    where: { id: data.productId, storeId },
    select: { id: true, storeId: true, name: true, shopifyProductId: true, store: { select: { domain: true } } },
  });

  if (!product) {
    throw new Error("Product not found.");
  }

  validateReviewInput(data);

  // Verified Buyer without recorded evidence is exactly what this field exists to prevent.
  if (data.verifiedPurchase && !data.verification) {
    throw new Error("A review can be marked Verified Buyer only with verification evidence.");
  }

  // Same published-review cap setReviewStatus enforces on approval — a CSV import
  // requesting auto-approve is just another way a review reaches published state, so it
  // can't bypass the Starter plan's limit. Falls back to PENDING rather than rejecting the
  // row outright, so an import never loses data, only defers moderation.
  let approveNow = false;
  if (data.autoApprove) {
    const permissions = await getStorePermissions(product.storeId);
    const limit = permissions.maxPublishedReviews;
    approveNow =
      limit === null ||
      (await prisma.review.count({ where: { storeId: product.storeId, deletedAt: null, isPublished: true } })) <
        limit;
  }

  const review = await prisma.review.create({
    data: {
      storeId: product.storeId,
      productId: product.id,
      productTitle: product.name,
      rating: data.rating,
      title: data.title?.trim() || null,
      content: data.content.trim(),
      reviewerName: data.reviewerName.trim(),
      reviewerEmail: data.reviewerEmail?.trim() || null,
      reviewerLocation: data.reviewerLocation?.trim() || null,
      verifiedPurchase: Boolean(data.verification),
      ...(data.verification
        ? {
            verificationSource: data.verification.source,
            verifiedOrderId: data.verification.orderId,
            verifiedAt: new Date(),
          }
        : {}),
      featured: data.featured ?? false,
      photoUrls: data.photoUrls || null,
      moderationStatus: data.moderationStatus ?? null,
      moderationReason: data.moderationReason ?? null,
      externalId: data.externalId || null,
      reply: data.reply || null,
      repliedAt: data.repliedAt ?? null,
      importSource: data.importSource || null,
      importBatchId: data.importBatchId || null,
      sourceVerified: data.sourceVerified ?? null,
      ...(data.createdAt ? { createdAt: data.createdAt } : {}),
      ...(approveNow ? { status: ReviewStatus.APPROVED, isPublished: true } : {}),
    },
    include: reviewInclude,
  });

  await recalculateProductStats(product.id);

  if (!data.skipFlowTrigger && product.store.domain) {
    void notifyReviewCreatedFlowTrigger({
      storeDomain: product.store.domain,
      shopifyProductId: product.shopifyProductId,
      rating: review.rating,
      title: review.title,
      content: review.content,
      reviewerName: review.reviewerName,
      verifiedPurchase: review.verifiedPurchase,
    });
  }

  return review;
}

// Status changes (PENDING/APPROVED/REJECTED) are deliberately not accepted here and go
// through approveReview/rejectReview instead, so the moderation workflow has one entry point.
export async function updateReview(storeId: string, id: string, data: UpdateReviewInput) {
  const existing = await requireReview(storeId, id);

  const nextContent = data.content ?? existing.content;

  validateReviewInput({
    rating: existing.rating,
    content: nextContent,
    reviewerName: existing.reviewerName,
    title: data.title !== undefined ? data.title : null,
  });

  let nextProductId = existing.productId;
  let nextProductTitle = existing.productTitle;

  if (data.productId && data.productId !== existing.productId) {
    // Scoped to the same store as the review being edited — a merchant can only ever
    // reassign a review to one of their own products, never move it onto another store's.
    const product = await prisma.product.findFirst({
      where: { id: data.productId, storeId },
      select: { id: true, name: true },
    });

    if (!product) {
      throw new Error("Product not found.");
    }

    nextProductId = product.id;
    nextProductTitle = product.name;
  }

  const review = await prisma.review.update({
    where: { id },
    data: {
      productId: nextProductId,
      productTitle: nextProductTitle,
      content: nextContent.trim(),
      ...(data.title !== undefined ? { title: data.title?.trim() || null } : {}),
      ...(data.reviewerEmail !== undefined ? { reviewerEmail: data.reviewerEmail?.trim() || null } : {}),
      ...(data.reviewerLocation !== undefined ? { reviewerLocation: data.reviewerLocation?.trim() || null } : {}),
      ...(data.featured !== undefined ? { featured: data.featured } : {}),
      ...(data.photoUrls !== undefined ? { photoUrls: data.photoUrls } : {}),
    },
    include: reviewInclude,
  });

  await recalculateProductStats(nextProductId);

  if (existing.productId !== nextProductId) {
    await recalculateProductStats(existing.productId);
  }

  return review;
}

export async function deleteReview(storeId: string, id: string) {
  const existing = await requireReview(storeId, id);

  const review = await prisma.review.update({
    where: { id },
    data: { deletedAt: new Date() },
    include: reviewInclude,
  });

  await recalculateProductStats(existing.productId);

  return review;
}

/** The hiddenReason/hiddenAt pair for a moderation transition, in both directions.
 *
 *  Rejecting stores the chosen reason (null when none was given — the column records what the
 *  merchant actually picked, and must not invent "other" on their behalf). Approving clears
 *  the pair, because a restored review is not a hidden one. */
function hideDecision(status: typeof ReviewStatus.APPROVED | typeof ReviewStatus.REJECTED, reason: unknown) {
  if (status !== ReviewStatus.REJECTED) {
    return { hiddenReason: null, hiddenAt: null };
  }
  return { hiddenReason: parseReviewHideReason(reason), hiddenAt: new Date() };
}

async function setReviewStatus(
  storeId: string,
  id: string,
  status: typeof ReviewStatus.APPROVED | typeof ReviewStatus.REJECTED,
  hideReason?: unknown,
) {
  const existing = await requireReview(storeId, id);

  // Archive is the gate on publication, and it outranks a moderation verdict.
  //
  // The Archive view renders the same bulk bar as every other view, so "Approve" sits directly
  // above a list of archived reviews. Writing `isPublished: status === APPROVED` here without
  // consulting archivedAt put a review in two places at once: listed in the Archive and live
  // on the storefront, while every statistic (all of which filter on LIVE_REVIEW) went on
  // excluding it — so a merchant who filed a review away found it back on their product page
  // and missing from the counts describing that page, with nothing raised anywhere.
  //
  // Approving an archived review still records the verdict; it just cannot put it back on the
  // storefront. Restoring is the one action that does that, and unarchiveReview already
  // recomputes isPublished from whatever status it finds.
  const isArchived = existing.archivedAt !== null;

  // Only a transition INTO published state can push a store over its plan's published-review
  // cap — re-approving an already-published review, or rejecting one, never needs this check.
  // Neither does approving an archived review, which publishes nothing: the cap limits what is
  // ON the storefront, and charging it here would stop a Free-plan merchant at their limit from
  // tidying up their Archive at all.
  if (status === ReviewStatus.APPROVED && !existing.isPublished && !isArchived) {
    const permissions = await getStorePermissions(existing.storeId);
    const limit = permissions.maxPublishedReviews;

    if (limit !== null) {
      const publishedCount = await prisma.review.count({
        where: { storeId: existing.storeId, deletedAt: null, isPublished: true },
      });

      if (publishedCount >= limit) {
        throw new PermissionError(
          `The Free plan is limited to ${limit} published reviews. Upgrade to Pro for unlimited reviews.`,
          "growth",
        );
      }
    }
  }

  const review = await prisma.review.update({
    where: { id },
    data: {
      status,
      isPublished: status === ReviewStatus.APPROVED && !isArchived,
      // Hiding records WHY and WHEN; restoring clears both. A stale reason left on a
      // restored review would misreport it as hidden everywhere the column is read, and the
      // Spam view is a filter over exactly this column.
      ...hideDecision(status, hideReason),
    },
    include: reviewInclude,
  });

  await recalculateProductStats(existing.productId);

  // Fire-and-forget: never awaited, so this moderation action always returns immediately
  // regardless of AI latency. maybeAutoRegenerateAiSummary does its own threshold check
  // and only actually calls the AI provider when enough new approved reviews warrant it.
  if (status === ReviewStatus.APPROVED) {
    void maybeAutoRegenerateAiSummary(storeId, existing.productId);
    void maybeAutoRegenerateStoreAiSummary(storeId);
    void issueRewardIfEligible(storeId, {
      ...review,
      hasPhoto: review.media.some((item) => item.type === "IMAGE"),
      hasVideo: review.media.some((item) => item.type === "VIDEO"),
    });
  }

  return review;
}

// Shared by setReviewStatus (manual admin approve/reject) and r.$token.tsx (real-time
// auto-approval on submission) — the two places a review can ever become APPROVED. Fire-and-
// forget, same reasoning as maybeAutoRegenerateAiSummary above: reward issuance (a real
// Shopify GraphQL mutation) must never block or fail the approval action that triggered it.
// evaluateAndIssueReward itself never throws — every failure path is recorded on the Reward
// row — but this wrapper still swallows a rejection defensively, since this is a fire-and-
// forget call with no caller left to catch one.
export async function issueRewardIfEligible(
  storeId: string,
  review: {
    id: string;
    status: string;
    rating: number;
    verifiedPurchase: boolean;
    reviewerName: string;
    reviewerEmail: string | null;
    product: { name: string | null } | null;
    // Callers compute these rather than passing a raw media relation: r.$token.tsx's
    // auto-approval path evaluates a review before its media upload step has run (media
    // rows don't exist yet at creation time), so it has real upload-result booleans on hand
    // but no accurate ReviewMedia[] to derive them from; setReviewStatus's manual-approval
    // path derives them from the review's real, already-populated `media` include instead.
    hasPhoto: boolean;
    hasVideo: boolean;
  },
): Promise<void> {
  try {
    const store = await getStoreById(storeId);
    if (!store) return;

    await evaluateAndIssueReward({
      reviewId: review.id,
      storeId,
      // store.domain is always set by getOrCreateStore (store.server.ts) — this fallback
      // only matters for a hypothetically stale row from before that field existed, and
      // slug is deterministically domain-minus-".myshopify.com" (see getSlug), so
      // reconstructing it back is exact, not a guess.
      storeDomain: store.domain ?? `${store.slug}.myshopify.com`,
      storeName: store.name,
      customerName: review.reviewerName,
      customerEmail: review.reviewerEmail,
      productName: review.product?.name || "your recent purchase",
      status: review.status,
      rating: review.rating,
      verifiedPurchase: review.verifiedPurchase,
      hasPhoto: review.hasPhoto,
      hasVideo: review.hasVideo,
    });
  } catch (error) {
    console.error(`[rewards] issueRewardIfEligible failed for review ${review.id}:`, error);
  }
}

export async function approveReview(storeId: string, id: string) {
  return setReviewStatus(storeId, id, ReviewStatus.APPROVED);
}

/** Hides a review. `hideReason` is one of REVIEW_HIDE_REASONS' ids; anything else is stored
 *  as no reason rather than being coerced. */
export async function rejectReview(storeId: string, id: string, hideReason?: unknown) {
  return setReviewStatus(storeId, id, ReviewStatus.REJECTED, hideReason);
}

/**
 * Files a review away: out of the working queue, off the storefront, out of every statistic.
 *
 * Deliberately does NOT touch status, hiddenReason or hiddenAt. Archiving is not a moderation
 * verdict — it is the merchant saying they are finished with this one — so the moderation
 * history it arrived with is exactly what it leaves with, and restoring puts that state back
 * untouched. isPublished is forced false because an archived review must not render, and it
 * is recomputed from status on restore.
 */
export async function archiveReview(storeId: string, id: string) {
  const existing = await requireReview(storeId, id);

  const review = await prisma.review.update({
    where: { id: existing.id },
    data: { archivedAt: new Date(), isPublished: false },
    include: reviewInclude,
  });

  // The review just left the public set, so the product's totals are now wrong.
  await recalculateProductStats(existing.productId);

  return review;
}

/** Brings an archived review back, with the moderation state it was archived in. */
export async function unarchiveReview(storeId: string, id: string) {
  const existing = await requireReview(storeId, id);

  const review = await prisma.review.update({
    where: { id: existing.id },
    data: { archivedAt: null, isPublished: existing.status === ReviewStatus.APPROVED },
    include: reviewInclude,
  });

  await recalculateProductStats(existing.productId);

  return review;
}

export async function replyToReview(storeId: string, id: string, reply: string) {
  await requireReview(storeId, id);

  const trimmedReply = reply.trim();

  if (!trimmedReply) {
    throw new Error("Reply cannot be empty.");
  }

  return prisma.review.update({
    where: { id },
    data: { reply: trimmedReply, repliedAt: new Date() },
    include: reviewInclude,
  });
}

export async function deleteReply(storeId: string, id: string) {
  await requireReview(storeId, id);

  return prisma.review.update({
    where: { id },
    data: { reply: null, repliedAt: null },
    include: reviewInclude,
  });
}

export interface BulkReviewMutationResult {
  count: number;
  affectedProductIds: string[];
}

// Scoped to `storeId` in the same query that resolves which ids are even real — a
// cross-tenant id in the selection is silently excluded rather than throwing, exactly like a
// non-existent id would be, so a bulk action can never touch or even reveal the existence of
// another store's reviews.
export async function bulkModerateReviews(
  storeId: string,
  ids: string[],
  status: typeof ReviewStatus.APPROVED | typeof ReviewStatus.REJECTED,
  hideReason?: unknown,
): Promise<BulkReviewMutationResult> {
  if (ids.length === 0) {
    return { count: 0, affectedProductIds: [] };
  }

  const owned = await prisma.review.findMany({
    where: { id: { in: ids }, storeId, deletedAt: null },
    // archivedAt is selected because it decides this row's isPublished — see setReviewStatus's
    // own note on why archive outranks a moderation verdict. The Archive view shows the same
    // bulk bar as every other view, so a bulk approve over archived rows is two clicks away.
    select: { id: true, productId: true, isPublished: true, archivedAt: true },
  });

  if (owned.length === 0) {
    return { count: 0, affectedProductIds: [] };
  }

  const affectedProductIds = Array.from(new Set(owned.map((review) => review.productId)));

  // Same cap setReviewStatus enforces for a single approval — bulk-approve is a separate
  // updateMany() call, not a loop over setReviewStatus, so it needs its own check. Archived
  // rows are excluded for the same reason they are there: they are not about to be published,
  // so they cost nothing against a limit on what is on the storefront.
  if (status === ReviewStatus.APPROVED) {
    const permissions = await getStorePermissions(storeId);
    const limit = permissions.maxPublishedReviews;

    if (limit !== null) {
      const alreadyPublished = await prisma.review.count({
        where: { storeId, deletedAt: null, isPublished: true },
      });
      const aboutToApprove = owned.filter(
        (review) => !review.isPublished && review.archivedAt === null,
      ).length;

      if (alreadyPublished + aboutToApprove > limit) {
        throw new PermissionError(
          `The Free plan is limited to ${limit} published reviews. Upgrade to Pro for unlimited reviews.`,
          "growth",
        );
      }
    }
  }

  // Same record as a single moderation — a reason must not be something a merchant can skip
  // simply by selecting several reviews instead of one.
  const moderation = { status, ...hideDecision(status, hideReason) };

  // One updateMany cannot write two different isPublished values, so an approval that spans
  // the Archive is split exactly as bulkSetReviewArchived splits on status. A rejection needs
  // no split: hiding publishes nothing either way.
  const groups =
    status === ReviewStatus.APPROVED
      ? [
          { ids: owned.filter((r) => r.archivedAt === null).map((r) => r.id), isPublished: true },
          { ids: owned.filter((r) => r.archivedAt !== null).map((r) => r.id), isPublished: false },
        ]
      : [{ ids: owned.map((r) => r.id), isPublished: false }];

  const results = await Promise.all(
    groups
      .filter((group) => group.ids.length > 0)
      .map((group) =>
        prisma.review.updateMany({
          where: { id: { in: group.ids }, deletedAt: null },
          data: { ...moderation, isPublished: group.isPublished },
        }),
      ),
  );
  const result = { count: results.reduce((total, r) => total + r.count, 0) };

  await Promise.all(affectedProductIds.map((productId) => recalculateProductStats(productId)));

  if (status === ReviewStatus.APPROVED) {
    affectedProductIds.forEach((productId) => void maybeAutoRegenerateAiSummary(storeId, productId));
    void maybeAutoRegenerateStoreAiSummary(storeId);
  }

  return { count: result.count, affectedProductIds };
}

/**
 * Archives or restores many reviews at once.
 *
 * Scoped by storeId in the same query that resolves which ids exist, exactly as
 * bulkModerateReviews is: a cross-tenant id is silently excluded rather than throwing, so a
 * bulk action can never touch or even reveal another store's reviews.
 *
 * Restoring recomputes isPublished per review from the status each one kept while archived,
 * which is why this reads `status` and cannot be a single blanket updateMany.
 */
export async function bulkSetReviewArchived(
  storeId: string,
  ids: string[],
  archived: boolean,
): Promise<BulkReviewMutationResult> {
  if (ids.length === 0) {
    return { count: 0, affectedProductIds: [] };
  }

  const owned = await prisma.review.findMany({
    where: { id: { in: ids }, storeId, deletedAt: null },
    select: { id: true, productId: true, status: true },
  });

  if (owned.length === 0) {
    return { count: 0, affectedProductIds: [] };
  }

  const affectedProductIds = Array.from(new Set(owned.map((review) => review.productId)));

  if (archived) {
    // Uniform: everything being archived becomes unpublished, whatever its status.
    const result = await prisma.review.updateMany({
      where: { id: { in: owned.map((review) => review.id) }, deletedAt: null },
      data: { archivedAt: new Date(), isPublished: false },
    });

    await Promise.all(affectedProductIds.map((productId) => recalculateProductStats(productId)));
    return { count: result.count, affectedProductIds };
  }

  // Restoring: only the previously-approved ones go back on the storefront, so this groups by
  // status rather than updating every row the same way.
  const approvedIds = owned.filter((r) => r.status === ReviewStatus.APPROVED).map((r) => r.id);
  const otherIds = owned.filter((r) => r.status !== ReviewStatus.APPROVED).map((r) => r.id);

  const [approvedResult, otherResult] = await Promise.all([
    approvedIds.length
      ? prisma.review.updateMany({ where: { id: { in: approvedIds } }, data: { archivedAt: null, isPublished: true } })
      : Promise.resolve({ count: 0 }),
    otherIds.length
      ? prisma.review.updateMany({ where: { id: { in: otherIds } }, data: { archivedAt: null, isPublished: false } })
      : Promise.resolve({ count: 0 }),
  ]);

  await Promise.all(affectedProductIds.map((productId) => recalculateProductStats(productId)));

  return { count: approvedResult.count + otherResult.count, affectedProductIds };
}

export async function bulkDeleteReviews(storeId: string, ids: string[]): Promise<BulkReviewMutationResult> {
  if (ids.length === 0) {
    return { count: 0, affectedProductIds: [] };
  }

  const owned = await prisma.review.findMany({
    where: { id: { in: ids }, storeId, deletedAt: null },
    select: { id: true, productId: true },
  });

  if (owned.length === 0) {
    return { count: 0, affectedProductIds: [] };
  }

  const ownedIds = owned.map((review) => review.id);
  const affectedProductIds = Array.from(new Set(owned.map((review) => review.productId)));

  const result = await prisma.review.updateMany({
    where: { id: { in: ownedIds }, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  await Promise.all(affectedProductIds.map((productId) => recalculateProductStats(productId)));

  return { count: result.count, affectedProductIds };
}

export interface HelpfulVoteResult {
  helpfulCount: number;
  notHelpfulCount: number;
  vote: HelpfulVoteValue;
}

// Only APPROVED, non-deleted reviews are votable — matches the same public-visibility
// rule every other storefront-facing query in this file already enforces. The unique
// (reviewId, visitorId) constraint on ReviewHelpfulVote is what actually guarantees
// "exactly one vote per visitor, can change it" — this upsert is just the one operation
// that constraint allows. Counts are always recomputed from the vote rows themselves
// inside the same transaction as the upsert (never incremented ad hoc), so a race between
// two concurrent votes can't produce a count that doesn't match what's actually stored —
// this is the "never trust client-side counts" rule applied server-side too.
//
// `storeId` is REQUIRED and is the tenant gate, matching the storeId-scoped ownership check
// every mutation in this file already performs (see requireReview). Without it this function
// accepted any review id in the database: an App-Proxy-signed request from one shop could vote
// on another shop's reviews, and review ids are not secret — api.public.v1.reviews.tsx returns
// them for every approved review on the network, unauthenticated, 48 per page. Since
// rankByHelpfulness orders the storefront's "Most helpful" tab by helpfulCount, that was a
// cross-tenant write to a signal shoppers actually see.
export async function castHelpfulVote(
  storeId: string,
  reviewId: string,
  visitorId: string,
  vote: HelpfulVoteValue,
): Promise<HelpfulVoteResult> {
  if (!visitorId) {
    throw new Error("A visitor identifier is required.");
  }

  return prisma.$transaction(async (tx) => {
    const review = await tx.review.findFirst({
      // storeId inside the same query as the visibility rules, not a second check afterwards —
      // a review belonging to another store is indistinguishable from one that doesn't exist.
      where: { id: reviewId, storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
      select: { id: true },
    });

    if (!review) {
      throw new Error("Review not found.");
    }

    await tx.reviewHelpfulVote.upsert({
      where: { reviewId_visitorId: { reviewId, visitorId } },
      update: { vote },
      create: { reviewId, visitorId, vote },
    });

    const [helpfulCount, notHelpfulCount] = await Promise.all([
      tx.reviewHelpfulVote.count({ where: { reviewId, vote: HelpfulVoteValue.HELPFUL } }),
      tx.reviewHelpfulVote.count({ where: { reviewId, vote: HelpfulVoteValue.NOT_HELPFUL } }),
    ]);

    await tx.review.update({
      where: { id: reviewId },
      data: { helpfulCount, notHelpfulCount },
    });

    return { helpfulCount, notHelpfulCount, vote };
  });
}

// Batched lookup of one visitor's existing votes across many reviews — used by the public
// reviews endpoint to annotate each review with the requesting visitor's own vote (if
// any), so a returning shopper sees their prior choice reflected instead of a blank state.
export async function getVisitorVotes(
  reviewIds: string[],
  visitorId: string | null | undefined,
): Promise<Record<string, HelpfulVoteValue>> {
  if (!visitorId || reviewIds.length === 0) {
    return {};
  }

  const votes = await prisma.reviewHelpfulVote.findMany({
    where: { reviewId: { in: reviewIds }, visitorId },
    select: { reviewId: true, vote: true },
  });

  const result: Record<string, HelpfulVoteValue> = {};
  for (const { reviewId, vote } of votes) {
    result[reviewId] = vote as HelpfulVoteValue;
  }
  return result;
}

function wilsonLowerBound(positive: number, total: number): number {
  if (total === 0) return 0;

  const z = 1.96; // 95% confidence
  const phat = positive / total;

  return (
    (phat + (z * z) / (2 * total) - z * Math.sqrt((phat * (1 - phat) + (z * z) / (4 * total)) / total)) /
    (1 + (z * z) / total)
  );
}

const HELPFUL_RANK_HALF_LIFE_DAYS = 180;

function ageDecay(createdAt: Date): number {
  const ageDays = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24);
  return Math.pow(0.5, ageDays / HELPFUL_RANK_HALF_LIFE_DAYS);
}

function helpfulnessScore(review: { helpfulCount: number; notHelpfulCount: number; createdAt: Date }): number {
  const total = review.helpfulCount + review.notHelpfulCount;
  const quality = wilsonLowerBound(review.helpfulCount, total);
  // Blended 70/30 rather than a straight multiply: a genuinely well-regarded old review
  // stays visible instead of decaying to near-zero, while two reviews of comparable
  // quality still favor the more recent one — "avoid older reviews permanently
  // dominating" without making them disappear outright.
  return quality * (0.7 + 0.3 * ageDecay(review.createdAt));
}

// "Most Helpful" sort for the public storefront widget. Deliberately not a stored/DB-
// ordered column: the widget fetches its full review batch (capped at 50, see
// getProductReviews's limit in api.reviews.tsx) in one request and re-sorts it here,
// so this only ever runs over a small, already-fetched array — no pagination concerns.
// The admin's "sort by Helpful" is a separate, simpler `ORDER BY helpfulCount DESC` at
// the query level (see queryReviews) because that view paginates over a store's entire
// review history and doesn't need Wilson-score sophistication for a moderation queue.
export function rankByHelpfulness<T extends { helpfulCount: number; notHelpfulCount: number; createdAt: Date }>(
  reviews: T[],
): T[] {
  return [...reviews].sort((a, b) => helpfulnessScore(b) - helpfulnessScore(a));
}

// ---------------------------------------------------------------------------------------------
// Storefront Product Reviews: one page of a product's (or product group's) published reviews.
//
// The widget used to receive the latest 50 reviews and page through them in the browser, so a
// product's 51st review could never be read on the storefront. This pages on the server.

export type StorefrontReviewSort = "recent" | "helpful" | "highest" | "lowest";
/** A star rating ("1"–"5") or "media" (reviews with photos or video). */
export type StorefrontReviewFilter = "" | "1" | "2" | "3" | "4" | "5" | "media";

export const STOREFRONT_REVIEW_PAGE_MAX = 50;
// "Most helpful" is a Wilson-score ranking that cannot run in SQL, so it ranks this many of
// the most recent reviews in memory. Products past this size page through the rest by recency.
const HELPFUL_RANKING_WINDOW = 1000;

export function parseStorefrontReviewSort(value: string | null): StorefrontReviewSort {
  return value === "helpful" || value === "highest" || value === "lowest" ? value : "recent";
}

export function parseStorefrontReviewFilter(value: string | null): StorefrontReviewFilter {
  return value === "media" || (value !== null && /^[1-5]$/.test(value)) ? (value as StorefrontReviewFilter) : "";
}

export async function getStorefrontProductReviewPage(
  productIds: string[],
  options: { sort: StorefrontReviewSort; filter: StorefrontReviewFilter; offset: number; limit: number },
): Promise<{ reviews: ReviewWithProduct[]; total: number; hasMore: boolean }> {
  const limit = Math.min(Math.max(1, Math.floor(options.limit)), STOREFRONT_REVIEW_PAGE_MAX);
  const offset = Math.max(0, Math.floor(options.offset));

  const where: Prisma.ReviewWhereInput = {
    productId: { in: productIds },
    ...LIVE_REVIEW,
    status: ReviewStatus.APPROVED,
    ...(options.filter === "media"
      ? { media: { some: {} } }
      : options.filter
        ? { rating: Number(options.filter) }
        : {}),
  };

  const total = await prisma.review.count({ where });

  if (options.sort === "helpful") {
    const window = await prisma.review.findMany({
      where,
      include: reviewInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: HELPFUL_RANKING_WINDOW,
    });
    const ranked = rankByHelpfulness(window);
    // A page that starts inside the ranked window comes from it, even if that makes it short,
    // so no review appears twice across the boundary.
    if (offset < ranked.length || ranked.length < HELPFUL_RANKING_WINDOW) {
      const page = ranked.slice(offset, offset + limit);
      return { reviews: page, total, hasMore: offset + page.length < total };
    }
    // Past the ranked window: continue by recency, which is the window's own order.
    const rest = await prisma.review.findMany({
      where,
      include: reviewInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: limit,
    });
    return { reviews: rest, total, hasMore: offset + rest.length < total };
  }

  const orderBy: Prisma.ReviewOrderByWithRelationInput[] =
    options.sort === "highest"
      ? [{ rating: "desc" }, { createdAt: "desc" }, { id: "desc" }]
      : options.sort === "lowest"
        ? [{ rating: "asc" }, { createdAt: "desc" }, { id: "desc" }]
        : [{ createdAt: "desc" }, { id: "desc" }];

  const reviews = await prisma.review.findMany({ where, include: reviewInclude, orderBy, skip: offset, take: limit });
  return { reviews, total, hasMore: offset + reviews.length < total };
}
