// Storefront review verification: a reviewer confirms the email address they left, and if that
// address has a Shopify order containing the product, the review becomes Verified Buyer with
// source "email_confirmed". This is the web-review path Judge.me documents (a confirmed email
// that matches an order), and the only way a storefront review can be verified.
//
// What it cannot do: Shopify gives apps the last 60 days of orders unless the app has
// read_all_orders, so an older purchase does not match. The review then stays unverified; it is
// never marked verified on the strength of the email alone.
import crypto from "node:crypto";

import prisma from "../db.server";
import { evaluateReview, getModerationSettings } from "./moderationRules.server";
import { getGroupedProductIds } from "./productGroup.server";
import { emailSuppressionService } from "./emailSuppression.server";
import { parseWebReviewPolicy, type WebReviewPolicy } from "./reviewVerification.shared";

/** moderationStatus of a storefront review waiting for its author to confirm their email. */
export const AWAITING_CONFIRMATION = "awaiting_confirmation";

const HMAC_NAMESPACE = "imagyn-review-confirmation";

function getSecret(): string {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) throw new Error("SHOPIFY_API_SECRET is not set.");
  return secret;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function generateConfirmationToken(reviewId: string, email: string): string {
  return crypto.createHmac("sha256", getSecret()).update(`${HMAC_NAMESPACE}:${reviewId}:${normalizeEmail(email)}`).digest("hex");
}

export function verifyConfirmationToken(reviewId: string, email: string, token: string): boolean {
  const expected = Buffer.from(generateConfirmationToken(reviewId, email));
  const actual = Buffer.from(token);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export function buildReviewConfirmationUrl(reviewId: string, email: string): string {
  const appUrl = (process.env.SHOPIFY_APP_URL || process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
  const params = new URLSearchParams({ review: reviewId, token: generateConfirmationToken(reviewId, email) });
  return `${appUrl}/confirm-review?${params.toString()}`;
}

/** Whether a storefront submission should be asked to confirm its email. */
export function shouldRequestConfirmation(policy: WebReviewPolicy, confirmationEnabled: boolean, email: string | null): boolean {
  if (!email) return false;
  return policy === "confirmed_buyers" || confirmationEnabled;
}

// ---------------------------------------------------------------------------------------------
// Order matching

export interface OrderSummary {
  /** Legacy numeric id, the form ReviewRequest.shopifyOrderId and verifiedOrderId use. */
  id: string;
  cancelled: boolean;
  productIds: string[];
}

/** The newest uncancelled order that contains one of the products. Pure. */
export function findMatchingOrder(orders: OrderSummary[], shopifyProductIds: string[]): string | null {
  const wanted = new Set(shopifyProductIds.map(legacyId));
  for (const order of orders) {
    if (order.cancelled) continue;
    if (order.productIds.some((id) => wanted.has(legacyId(id)))) return legacyId(order.id);
  }
  return null;
}

function legacyId(id: string): string {
  const slash = id.lastIndexOf("/");
  return slash >= 0 ? id.slice(slash + 1) : id;
}

const ORDERS_BY_EMAIL = `#graphql
  query ReviewVerificationOrders($query: String!) {
    orders(first: 25, query: $query, sortKey: PROCESSED_AT, reverse: true) {
      nodes {
        id
        cancelledAt
        lineItems(first: 50) { nodes { product { id } } }
      }
    }
  }`;

type OrdersResult = {
  data?: {
    orders: {
      nodes: Array<{ id: string; cancelledAt: string | null; lineItems: { nodes: Array<{ product: { id: string } | null }> } }>;
    };
  };
  errors?: Array<{ message: string }>;
};

async function fetchOrdersByEmail(storeDomain: string, email: string): Promise<OrderSummary[]> {
  const { unauthenticated } = await import("../shopify.server");
  const { admin } = await unauthenticated.admin(storeDomain);
  // Quotes are stripped rather than escaped: an address never needs one, and Shopify's search
  // syntax would treat it as the end of the term.
  const response = await admin.graphql(ORDERS_BY_EMAIL, { variables: { query: `email:"${email.replace(/"/g, "")}"` } });
  const body = (await response.json()) as OrdersResult;
  if (body.errors?.length || !body.data) {
    throw new Error(body.errors?.map((error) => error.message).join(" ") || "Shopify returned no orders data.");
  }
  return body.data.orders.nodes.map((order) => ({
    id: order.id,
    cancelled: Boolean(order.cancelledAt),
    productIds: order.lineItems.nodes.flatMap((item) => (item.product ? [item.product.id] : [])),
  }));
}

// ---------------------------------------------------------------------------------------------
// Confirmation

export type ConfirmationOutcome =
  | "verified" // confirmed, matched an order: Verified Buyer
  | "confirmed" // confirmed, but no order in the last 60 days contains the product
  | "already_verified"
  | "order_already_used" // the matching order already verifies another review of this product
  | "unavailable" // Shopify could not be asked; the confirmation is recorded and can be retried
  | "invalid";

export async function confirmReviewEmail(reviewId: string, token: string, now: Date = new Date()): Promise<ConfirmationOutcome> {
  const review = await prisma.review.findUnique({
    where: { id: reviewId },
    select: {
      id: true,
      storeId: true,
      productId: true,
      rating: true,
      title: true,
      content: true,
      status: true,
      reviewerEmail: true,
      verifiedPurchase: true,
      moderationStatus: true,
      deletedAt: true,
      store: { select: { domain: true } },
    },
  });

  if (!review || review.deletedAt || !review.reviewerEmail || !verifyConfirmationToken(review.id, review.reviewerEmail, token)) {
    return "invalid";
  }
  if (review.verifiedPurchase) return "already_verified";

  await prisma.review.update({ where: { id: review.id }, data: { emailConfirmedAt: now } });

  if (!review.store.domain) return "unavailable";

  const productIds = await getGroupedProductIds(review.productId);
  const products = await prisma.product.findMany({ where: { id: { in: productIds } }, select: { shopifyProductId: true } });
  const shopifyProductIds = products.flatMap((product) => (product.shopifyProductId ? [product.shopifyProductId] : []));

  let orderId: string | null;
  try {
    orderId = findMatchingOrder(await fetchOrdersByEmail(review.store.domain, review.reviewerEmail), shopifyProductIds);
  } catch (error) {
    console.error(`[reviewVerification] order lookup failed for review ${review.id}:`, error instanceof Error ? error.message : error);
    return "unavailable";
  }
  if (!orderId) return "confirmed";

  // One purchase verifies one review of a product.
  const alreadyUsed = await prisma.review.count({
    where: { storeId: review.storeId, productId: { in: productIds }, verifiedOrderId: orderId, id: { not: review.id } },
  });
  if (alreadyUsed > 0) return "order_already_used";

  await prisma.review.update({
    where: { id: review.id },
    data: { verifiedPurchase: true, verificationSource: "email_confirmed", verifiedOrderId: orderId, verifiedAt: now },
  });

  // A review held only for this confirmation now goes through the store's Moderation Rules as
  // the verified review it is. Without rules (all-manual moderation) it stays for the merchant.
  if (review.status === "PENDING" && review.moderationStatus === AWAITING_CONFIRMATION) {
    const decision = evaluateReview(await getModerationSettings(review.storeId), {
      rating: review.rating,
      title: review.title,
      content: review.content,
      verifiedPurchase: true,
    });
    if (decision.autoApprove) {
      const { approveReview } = await import("./review.server");
      await approveReview(review.storeId, review.id);
    }
  }

  return "verified";
}

// ---------------------------------------------------------------------------------------------
// The confirmation email

export async function sendReviewConfirmationEmail(input: {
  storeId: string;
  storeName: string;
  reviewId: string;
  email: string;
  productName: string;
  policy: string;
}): Promise<boolean> {
  try {
    if (await emailSuppressionService.isSuppressed(input.storeId, input.email)) return false;

    const url = buildReviewConfirmationUrl(input.reviewId, input.email);
    const waits = parseWebReviewPolicy(input.policy) === "confirmed_buyers";
    const { buildNoticeEmail } = await import("./notifications/templates.server");
    const { getEmailProvider } = await import("./notifications/provider.server");
    const email = await buildNoticeEmail(`Confirm your review of ${input.productName}`, {
      eyebrow: input.storeName,
      heading: "Confirm your review",
      preview: `One click confirms your review of ${input.productName}.`,
      paragraphs: [
        `Thanks for reviewing ${input.productName}. Confirm this is your email address and we will check it against your orders from ${input.storeName}.`,
        waits
          ? "Your review is published once it is confirmed and matches an order. If it matches, it also shows the Verified Buyer mark."
          : "If it matches an order, your review shows the Verified Buyer mark.",
      ],
      buttonLabel: "Confirm my review",
      buttonUrl: url,
      footnote: "If you didn't write this review, ignore this email and nothing will happen.",
    });
    await getEmailProvider().sendEmail({ to: input.email, fromName: input.storeName, ...email, tags: { email_type: "review_confirmation" } });
    return true;
  } catch (error) {
    console.error(`[reviewVerification] confirmation email failed for review ${input.reviewId}:`, error instanceof Error ? error.message : error);
    return false;
  }
}
