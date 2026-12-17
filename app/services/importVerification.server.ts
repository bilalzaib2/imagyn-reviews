// Verifying imported reviews against the store's own Shopify orders.
//
// An imported review arrives unverified, always (docs/IMPORT_VERIFICATION_POLICY.md): a CSV
// row's "verified" flag is the source platform's claim, kept in `sourceVerified`, and never
// becomes Imagyn's Verified Buyer mark by itself. This is the one way an imported review earns
// the mark: its reviewer's email has a real order in this store, placed before the review was
// written, that contains the reviewed product (or a product grouped with it). The same evidence
// Judge.me documents for verified reviews, checked against Shopify rather than trusted from a
// file.
//
// The rules, each a refusal rather than a guess:
//   - no email on the review          → cannot be checked
//   - cancelled or voided order       → not a purchase
//   - order placed after the review   → not evidence for that review (a day's grace for time
//                                       zones between the platforms)
//   - order already verifies another review of the same product → one purchase, one review
// Cash-on-delivery orders count like any other: an uncancelled COD order is a real purchase
// whether or not payment has been collected yet.
//
// What it cannot see: Shopify shows this app the last 60 days of orders (read_orders without
// read_all_orders). An older purchase does not match, and the review stays unverified; the
// result says how many reviews that affects rather than passing it off as "no order".
//
// Writes are guarded (`verifiedPurchase: false` in the update's where), so running it twice, or
// alongside another run, never verifies a review twice or overwrites other evidence. Runs in
// chunks of emails so a large import never holds one request for minutes; the caller passes
// the returned cursor back until it is null.
import prisma from "../db.server";
import { getGroupedProductIds } from "./productGroup.server";

type GraphqlClient = {
  graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>;
};

export const ORDER_WINDOW_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_EMAILS_PER_CHUNK = 20;

export interface ImportedOrder {
  /** Legacy numeric id, the form verifiedOrderId stores. */
  id: string;
  processedAt: Date;
  cancelled: boolean;
  voided: boolean;
  productIds: string[];
}

export interface ImportVerificationProgress {
  /** Distinct reviewer emails still waiting to be checked, including this chunk's. */
  totalEmails: number;
  emailsChecked: number;
  reviewsChecked: number;
  verified: number;
  /** No order from this email contains the product. */
  noMatchingOrder: number;
  /** Of noMatchingOrder: written before Shopify's 60-day order window, so the purchase may be invisible. */
  beyondOrderWindow: number;
  /** A matching order exists but already verifies another review of the product. */
  orderAlreadyUsed: number;
  /** Shopify could not be asked about this email. Left unverified, safe to retry. */
  lookupFailed: number;
  /** Pass back to continue; null when every email has been checked. */
  nextCursor: string | null;
}

const legacyId = (id: string) => id.slice(id.lastIndexOf("/") + 1);
const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * The order that verifies one imported review, or why none does. Pure.
 *
 * Newest qualifying order first, so a repeat buyer's latest purchase before the review is the
 * one recorded.
 */
export function findOrderForImportedReview(
  orders: ImportedOrder[],
  shopifyProductIds: string[],
  reviewCreatedAt: Date,
  usedOrderIds: ReadonlySet<string>,
): { orderId: string } | { reason: "no_matching_order" | "order_already_used" } {
  const wanted = new Set(shopifyProductIds.map(legacyId));
  const latestAllowed = reviewCreatedAt.getTime() + DAY_MS;

  const qualifying = orders
    .filter((order) => !order.cancelled && !order.voided)
    .filter((order) => order.processedAt.getTime() <= latestAllowed)
    .filter((order) => order.productIds.some((id) => wanted.has(legacyId(id))))
    .sort((a, b) => b.processedAt.getTime() - a.processedAt.getTime());

  if (qualifying.length === 0) return { reason: "no_matching_order" };
  const unused = qualifying.find((order) => !usedOrderIds.has(legacyId(order.id)));
  return unused ? { orderId: legacyId(unused.id) } : { reason: "order_already_used" };
}

const ORDERS_BY_EMAIL = `#graphql
  query ImportVerificationOrders($query: String!) {
    orders(first: 50, query: $query, sortKey: PROCESSED_AT, reverse: true) {
      nodes {
        id
        processedAt
        cancelledAt
        displayFinancialStatus
        lineItems(first: 100) { nodes { product { id } } }
      }
    }
  }`;

type OrdersResult = {
  data?: {
    orders: {
      nodes: Array<{
        id: string;
        processedAt: string;
        cancelledAt: string | null;
        displayFinancialStatus: string | null;
        lineItems: { nodes: Array<{ product: { id: string } | null }> };
      }>;
    };
  };
  errors?: Array<{ message: string }>;
};

async function fetchOrdersForEmail(admin: GraphqlClient, email: string): Promise<ImportedOrder[]> {
  // Quotes are stripped rather than escaped: an address never needs one, and Shopify's search
  // syntax would read it as the end of the term.
  const response = await admin.graphql(ORDERS_BY_EMAIL, { variables: { query: `email:"${email.replace(/"/g, "")}"` } });
  const body = (await response.json()) as OrdersResult;
  if (body.errors?.length || !body.data) {
    throw new Error(body.errors?.map((error) => error.message).join(" ") || "Shopify returned no orders data.");
  }
  return body.data.orders.nodes.map((order) => ({
    id: order.id,
    processedAt: new Date(order.processedAt),
    cancelled: Boolean(order.cancelledAt),
    voided: order.displayFinancialStatus === "VOIDED",
    productIds: order.lineItems.nodes.flatMap((item) => (item.product ? [item.product.id] : [])),
  }));
}

const UNVERIFIED_IMPORT = { deletedAt: null, importSource: { not: null }, verifiedPurchase: false, reviewerEmail: { not: null } } as const;

/** Checks the next chunk of reviewer emails. Pass `cursor` from the previous call to continue. */
export async function verifyImportedReviews(
  admin: GraphqlClient,
  storeId: string,
  options: { cursor?: string | null; emailsPerChunk?: number; now?: Date } = {},
): Promise<ImportVerificationProgress> {
  const now = options.now ?? new Date();
  const emailsPerChunk = options.emailsPerChunk ?? DEFAULT_EMAILS_PER_CHUNK;

  const rows = await prisma.review.findMany({
    where: { storeId, ...UNVERIFIED_IMPORT },
    select: { id: true, reviewerEmail: true, productId: true, createdAt: true },
  });

  const byEmail = new Map<string, typeof rows>();
  for (const row of rows) {
    const email = normalizeEmail(row.reviewerEmail ?? "");
    if (!email) continue;
    const list = byEmail.get(email) ?? [];
    list.push(row);
    byEmail.set(email, list);
  }

  const remaining = [...byEmail.keys()].sort().filter((email) => !options.cursor || email > options.cursor);
  const chunk = remaining.slice(0, emailsPerChunk);

  const progress: ImportVerificationProgress = {
    totalEmails: remaining.length,
    emailsChecked: 0,
    reviewsChecked: 0,
    verified: 0,
    noMatchingOrder: 0,
    beyondOrderWindow: 0,
    orderAlreadyUsed: 0,
    lookupFailed: 0,
    nextCursor: remaining.length > chunk.length ? chunk[chunk.length - 1] : null,
  };

  const windowStart = now.getTime() - ORDER_WINDOW_DAYS * DAY_MS;
  // Orders already verifying a review, per product group, so one purchase verifies one review.
  const usedByGroup = new Map<string, Set<string>>();
  const groupCache = new Map<string, { key: string; productIds: string[]; shopifyProductIds: string[] }>();

  const groupFor = async (productId: string) => {
    const cached = groupCache.get(productId);
    if (cached) return cached;
    const productIds = (await getGroupedProductIds(productId)).sort();
    const products = await prisma.product.findMany({ where: { id: { in: productIds }, storeId }, select: { shopifyProductId: true } });
    const group = {
      key: productIds.join(","),
      productIds,
      shopifyProductIds: products.flatMap((product) => (product.shopifyProductId ? [product.shopifyProductId] : [])),
    };
    for (const id of productIds) groupCache.set(id, group);
    return group;
  };

  const usedOrdersFor = async (group: { key: string; productIds: string[] }) => {
    let used = usedByGroup.get(group.key);
    if (!used) {
      const verified = await prisma.review.findMany({
        where: { storeId, productId: { in: group.productIds }, verifiedOrderId: { not: null } },
        select: { verifiedOrderId: true },
      });
      used = new Set(verified.flatMap((review) => (review.verifiedOrderId ? [review.verifiedOrderId] : [])));
      usedByGroup.set(group.key, used);
    }
    return used;
  };

  for (const email of chunk) {
    const reviews = byEmail.get(email) ?? [];
    progress.emailsChecked += 1;

    let orders: ImportedOrder[];
    try {
      orders = await fetchOrdersForEmail(admin, email);
    } catch (error) {
      console.error(`[importVerification] order lookup failed for store ${storeId}:`, error instanceof Error ? error.message : error);
      progress.lookupFailed += reviews.length;
      progress.reviewsChecked += reviews.length;
      continue;
    }

    for (const review of reviews) {
      progress.reviewsChecked += 1;
      const group = await groupFor(review.productId);
      const used = await usedOrdersFor(group);
      const match = findOrderForImportedReview(orders, group.shopifyProductIds, review.createdAt, used);

      if ("reason" in match) {
        if (match.reason === "order_already_used") {
          progress.orderAlreadyUsed += 1;
        } else {
          progress.noMatchingOrder += 1;
          if (review.createdAt.getTime() < windowStart) progress.beyondOrderWindow += 1;
        }
        continue;
      }

      const { count } = await prisma.review.updateMany({
        where: { id: review.id, storeId, verifiedPurchase: false },
        data: { verifiedPurchase: true, verificationSource: "imported_verified", verifiedOrderId: match.orderId, verifiedAt: now },
      });
      if (count === 1) {
        used.add(match.orderId);
        progress.verified += 1;
      }
    }
  }

  return progress;
}

/** How many imported reviews are still unverified and have an email to check. */
export async function countUnverifiedImportedReviews(storeId: string): Promise<number> {
  return prisma.review.count({ where: { storeId, ...UNVERIFIED_IMPORT } });
}
