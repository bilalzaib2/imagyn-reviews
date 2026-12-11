import { beforeEach, describe, expect, it, vi } from "vitest";

// The billing route's only local action. With a live Shopify subscription it must answer with an
// error that sends the merchant to Shopify's plan page — the service has already refused to write.
const { requestStarterPlan } = vi.hoisted(() => ({ requestStarterPlan: vi.fn() }));

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "verveonline.myshopify.com" }, admin: {} })),
}));
vi.mock("../services/store.server", () => ({
  getOrCreateStore: vi.fn(async () => ({ id: "store_1", plan: "growth", planStatus: "active" })),
}));
vi.mock("../services/billing/billing.server", () => ({
  ensureDevelopmentStoreFlag: vi.fn(),
  getAllPlans: vi.fn(() => []),
  getBillingSnapshot: vi.fn(),
  hasShopifyManagedSubscription: vi.fn(),
  requestStarterPlan,
  syncBillingFromShopify: vi.fn(),
}));

import { action } from "./app.billing";

function post(intent: string) {
  const body = new FormData();
  body.set("_intent", intent);
  const request = new Request("https://app.imagyn.co/app/billing", { method: "POST", body });
  return action({ request, params: {}, context: {} } as never);
}

beforeEach(() => requestStarterPlan.mockReset());

describe("app.billing action: select-starter", () => {
  it("reports the Shopify-managed refusal instead of claiming success", async () => {
    requestStarterPlan.mockResolvedValue({ ok: false, reason: "shopify-subscription" });

    const result = await post("select-starter");

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/billed through Shopify/);
  });

  it("succeeds when the service selected Starter", async () => {
    requestStarterPlan.mockResolvedValue({ ok: true });

    expect(await post("select-starter")).toEqual({ ok: true });
    expect(requestStarterPlan).toHaveBeenCalledWith({}, { id: "store_1", plan: "growth", planStatus: "active" });
  });

  it("still rejects unknown intents", async () => {
    expect(await post("something-else")).toEqual({ ok: false, error: "Unsupported action." });
    expect(requestStarterPlan).not.toHaveBeenCalled();
  });
});
