// The contract between the Products screens and their actions — see
// app.reviews.actionContract.test.ts for why these exist.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "store.myshopify.com" }, admin: {} })),
}));

const store = {
  getOrCreateStore: vi.fn(async () => ({ id: "store_1" })),
  getProductSyncState: vi.fn(async () => ({ status: "idle" })),
  startProductSync: vi.fn(async () => undefined),
};
vi.mock("../services/store.server", () => store);

const productSync = {
  isProductSyncInProgress: vi.fn(() => false),
  runProductSync: vi.fn(async () => undefined),
};
vi.mock("../services/productSync.server", () => productSync);

vi.mock("../services/product.server", () => ({ getProductsPage: vi.fn(), getProductForStore: vi.fn() }));
vi.mock("../services/review.server", () => ({ getProductReviews: vi.fn() }));
vi.mock("../services/permissions", () => ({ getStorePermissions: vi.fn(async () => ({})) }));

const aiSummary = { getAiSummary: vi.fn(), regenerateAiSummary: vi.fn(async () => ({})) };
vi.mock("../services/aiSummary.server", () => aiSummary);

const products = await import("./app.products");
const productDetail = await import("./app.products_.$id");

function request(path: string, fields: Record<string, string> = {}) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return new Request(`https://example.com${path}`, { method: "POST", body: formData });
}

beforeEach(() => {
  vi.clearAllMocks();
  productSync.isProductSyncInProgress.mockReturnValue(false);
});

describe("app.products action — product sync", () => {
  it("marks the sync started, then runs it in the background for this shop and store", async () => {
    const result = await products.action({ request: request("/app/products"), params: {}, context: {} } as never);

    expect(store.startProductSync).toHaveBeenCalledWith("store_1");
    expect(productSync.runProductSync).toHaveBeenCalledWith("store.myshopify.com", "store_1");
    expect(result).toEqual({ ok: true, started: true });
  });

  it("refuses to start a second sync while one is running", async () => {
    productSync.isProductSyncInProgress.mockReturnValue(true);

    const result = await products.action({ request: request("/app/products"), params: {}, context: {} } as never);

    expect(result).toEqual({ ok: false, error: "A product sync is already in progress." });
    expect(store.startProductSync).not.toHaveBeenCalled();
    expect(productSync.runProductSync).not.toHaveBeenCalled();
  });

  it("reports a failure to start with the underlying message", async () => {
    store.startProductSync.mockRejectedValueOnce(new Error("Database unavailable."));

    const result = await products.action({ request: request("/app/products"), params: {}, context: {} } as never);

    expect(result).toEqual({ ok: false, error: "Database unavailable." });
  });
});

describe("app.products_.$id action — AI summary", () => {
  function post(fields: Record<string, string>, params: Record<string, string> = { id: "prod_1" }) {
    return productDetail.action({ request: request("/app/products/prod_1", fields), params, context: {} } as never);
  }

  it("regenerateAiSummary: takes the product from the URL, not from the form", async () => {
    const result = await post({ _intent: "regenerateAiSummary" });

    expect(aiSummary.regenerateAiSummary).toHaveBeenCalledWith("store_1", "prod_1");
    expect(result).toEqual({ ok: true, message: "AI Review Summary regenerated." });
  });

  it("rejects any other intent without calling the service", async () => {
    expect(await post({ _intent: "deleteAiSummary" })).toEqual({ ok: false, error: "Unsupported action." });
    expect(aiSummary.regenerateAiSummary).not.toHaveBeenCalled();
  });

  it("refuses a request with no product id", async () => {
    expect(await post({ _intent: "regenerateAiSummary" }, {})).toEqual({ ok: false, error: "Product ID is required." });
  });

  // The plan gate lives in the service (aiSummary.server.ts); the route must surface its
  // refusal rather than swallow it.
  it("surfaces the service's refusal, such as a plan gate, as a failed result", async () => {
    aiSummary.regenerateAiSummary.mockRejectedValueOnce(new Error("AI summaries are available on Pro."));

    expect(await post({ _intent: "regenerateAiSummary" })).toEqual({ ok: false, error: "AI summaries are available on Pro." });
  });
});
