import { describe, expect, it } from "vitest";

import { decideOrderReviewEligibility } from "./orderReviewEligibility.server";

const order = (overrides: Partial<Parameters<typeof decideOrderReviewEligibility>[0] & object> = {}) => ({
  cancelledAt: null,
  displayFinancialStatus: "PAID",
  refundedLineItemIds: [],
  ...overrides,
});

describe("decideOrderReviewEligibility", () => {
  it("is eligible for a paid order with nothing refunded", () => {
    expect(decideOrderReviewEligibility(order(), "11")).toBe("eligible");
  });

  // Cash on Delivery orders sit at PENDING until collected; that is not a reason to skip them.
  it("is eligible for an unpaid (COD) order", () => {
    expect(decideOrderReviewEligibility(order({ displayFinancialStatus: "PENDING" }), "11")).toBe("eligible");
  });

  it("is cancelled when the order was cancelled", () => {
    expect(decideOrderReviewEligibility(order({ cancelledAt: "2026-12-01T00:00:00Z" }), "11")).toBe("cancelled");
  });

  it.each(["REFUNDED", "VOIDED"])("is refunded when the whole order is %s", (status) => {
    expect(decideOrderReviewEligibility(order({ displayFinancialStatus: status }), "11")).toBe("refunded");
  });

  it("is refunded when this line item was refunded, matching gid against legacy id", () => {
    const partial = order({ displayFinancialStatus: "PARTIALLY_REFUNDED", refundedLineItemIds: ["gid://shopify/LineItem/11"] });
    expect(decideOrderReviewEligibility(partial, "11")).toBe("refunded");
  });

  it("stays eligible when a different line item was refunded", () => {
    const partial = order({ displayFinancialStatus: "PARTIALLY_REFUNDED", refundedLineItemIds: ["gid://shopify/LineItem/12"] });
    expect(decideOrderReviewEligibility(partial, "11")).toBe("eligible");
  });

  it("is unknown when the order could not be read", () => {
    expect(decideOrderReviewEligibility(null, "11")).toBe("unknown");
  });
});
