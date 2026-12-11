// The evidence behind Verified Buyer (Review.verificationSource). See the column's own comment
// in prisma/schema.prisma for what each value means and which code path assigns it.

export const VERIFICATION_SOURCES = [
  "order_backed",
  "email_confirmed",
  "imported_verified",
  "manually_verified",
  "legacy_seeded",
] as const;

export type VerificationSource = (typeof VERIFICATION_SOURCES)[number];

export function parseVerificationSource(value: string | null | undefined): VerificationSource | null {
  return VERIFICATION_SOURCES.includes(value as VerificationSource) ? (value as VerificationSource) : null;
}

/** What the merchant is told about a verified review's evidence, in the review detail panel. */
export const VERIFICATION_SOURCE_LABEL: Record<VerificationSource, string> = {
  order_backed: "Submitted from a review request for a Shopify order",
  email_confirmed: "Reviewer confirmed their email, and it matches an order for this product",
  imported_verified: "Imported, and matched to a Shopify order",
  manually_verified: "Verified by Imagyn Reviews",
  legacy_seeded: "Marked verified before verification evidence was recorded",
};

/** The storefront review form's policy (Store.webReviewPolicy). */
export const WEB_REVIEW_POLICIES = ["everyone", "confirmed_buyers", "off"] as const;
export type WebReviewPolicy = (typeof WEB_REVIEW_POLICIES)[number];

export function parseWebReviewPolicy(value: string | null | undefined): WebReviewPolicy {
  return WEB_REVIEW_POLICIES.includes(value as WebReviewPolicy) ? (value as WebReviewPolicy) : "everyone";
}

export const WEB_REVIEW_POLICY_LABEL: Record<WebReviewPolicy, string> = {
  everyone: "Anyone can write a review",
  confirmed_buyers: "Anyone can write one, but it is published only after the reviewer confirms an email that matches an order",
  off: "Only customers who receive a review request",
};

/** The detail-panel line for a verified review; a review verified before sources were recorded
 *  (null) says exactly that. */
export function verificationEvidenceLabel(source: string | null | undefined): string {
  const parsed = parseVerificationSource(source);
  return parsed ? VERIFICATION_SOURCE_LABEL[parsed] : VERIFICATION_SOURCE_LABEL.legacy_seeded;
}
