// The contract between the Coupons screen and its action, for the intent the rebuilt screen
// added: deleteDraft removes a campaign that never reached Shopify, through the service that
// refuses anything that did.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "store.myshopify.com" }, admin: {} })),
}));
vi.mock("../services/store.server", () => ({
  getOrCreateStore: vi.fn(async () => ({ id: "store_1", domain: "store.myshopify.com" })),
}));
const deleteDraftCoupon = vi.fn<(storeId: string, id: string) => Promise<void>>(async () => undefined);
vi.mock("../services/coupons.server", () => ({
  couponsService: { deleteDraftCoupon },
  CouponNotEligibleError: class CouponNotEligibleError extends Error {},
}));

const { action } = await import("./app.settings.coupons");

function post(body: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(body)) formData.set(key, value);
  return action({ request: new Request("https://example.com/app/settings/coupons", { method: "POST", body: formData }), params: {}, context: {} } as never);
}

beforeEach(() => vi.clearAllMocks());

describe("app.settings.coupons — deleteDraft", () => {
  it("deletes the named draft for the signed-in store only", async () => {
    expect(await post({ intent: "deleteDraft", id: "coupon_1" })).toEqual({ ok: true, message: "Draft deleted." });
    expect(deleteDraftCoupon).toHaveBeenCalledWith("store_1", "coupon_1");
  });

  it("reports the service's refusal for a campaign that reached Shopify", async () => {
    deleteDraftCoupon.mockRejectedValueOnce(new Error("This campaign was activated in Shopify, so it can only be ended, not deleted."));
    expect(await post({ intent: "deleteDraft", id: "coupon_2" })).toEqual({
      ok: false,
      error: "This campaign was activated in Shopify, so it can only be ended, not deleted.",
    });
  });
});
