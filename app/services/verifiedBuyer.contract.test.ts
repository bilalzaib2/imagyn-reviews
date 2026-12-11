import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Verified Buyer is a claim to shoppers that a purchase was checked. These pin every path that
// creates or edits a review, because a single route quietly writing `verifiedPurchase: true`
// would put the mark on reviews nobody verified — which is what the CSV-request path and the
// admin checkbox did until 2026-12-12 (docs/JUDGEME_PRODUCT_PARITY_AND_UX_BLUEPRINT.md §4.1).
const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8");

describe("who can mark a review Verified Buyer", () => {
  it("the review-request link verifies only when the request has a Shopify order behind it", () => {
    const route = read("app", "routes", "r.$token.tsx");
    expect(route).toContain("const verifiedPurchase = isOrderBackedRequest(result.request);");
    expect(route).not.toMatch(/verifiedPurchase:\s*true/);
    // And records why: the order behind it.
    expect(route).toContain('verification: verifiedPurchase ? { source: "order_backed", orderId: result.request.shopifyOrderId } : undefined,');
  });

  it("the storefront form never verifies", () => {
    expect(read("app", "routes", "api.reviews.tsx")).toMatch(/verifiedPurchase:\s*false/);
  });

  it("a review the merchant adds is never verified", () => {
    expect(read("app", "routes", "app.reviews_.new.tsx")).toMatch(/verifiedPurchase:\s*false,/);
  });

  it("the admin form has no verified control", () => {
    const form = read("app", "components", "reviews", "ReviewForm.tsx");
    expect(form).not.toContain('label="Verified purchase"');
    expect(form).not.toContain('onChange("verifiedPurchase"');
  });

  it("the edit route cannot send verification, rating or reviewer name", () => {
    const route = read("app", "routes", "app.reviews_.$id.edit.tsx");
    expect(route).not.toContain('formData.get("verifiedPurchase")');
    expect(route).not.toMatch(/updateReview\([^)]*rating:/s);
  });

  it("imports are never verified", () => {
    expect(read("app", "services", "reviewImportExport.server.ts")).toMatch(/verifiedPurchase:\s*false,/);
  });
});
