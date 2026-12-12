// The contract between the Product Reviews editor and its action: the editor posts the whole
// settings object as JSON under "settings"; the action saves it through the service, which
// normalizes it, and returns what was saved so the editor can show it.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "store.myshopify.com" }, admin: {} })),
}));
vi.mock("../services/store.server", () => ({
  getOrCreateStore: vi.fn(async () => ({ id: "store_1", aiSummaryOnProductReviewsEnabled: true })),
}));
vi.mock("../services/permissions", () => ({ getStorePermissions: vi.fn(async () => ({ canUseMultipleWidgetThemes: false })) }));
const widgets = {
  getProductReviewsSettings: vi.fn(async () => ({ showGallery: true })),
  saveProductReviewsSettings: vi.fn(async (_storeId: string, input: unknown) => ({ ...(input as object), saved: true })),
};
vi.mock("../services/widget.server", () => widgets);
const previewMock = vi.fn(async () => null);
vi.mock("../services/productReviewsPreview.server", () => ({ getProductReviewsPreviewData: previewMock }));

const { action, loader } = await import("./app.widgets_.product-reviews");

function post(body: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(body)) formData.set(key, value);
  return action({ request: new Request("https://example.com/app/widgets/product-reviews", { method: "POST", body: formData }), params: {}, context: {} } as never);
}

beforeEach(() => vi.clearAllMocks());

describe("app.widgets_.product-reviews", () => {
  it("saves the posted settings for the signed-in store and returns them", async () => {
    const result = await post({ settings: JSON.stringify({ showHistogram: false }) });

    expect(widgets.saveProductReviewsSettings).toHaveBeenCalledWith("store_1", { showHistogram: false });
    expect(result).toEqual({ ok: true, settings: { showHistogram: false, saved: true } });
  });

  it("refuses settings it cannot read, and saves nothing", async () => {
    expect(await post({ settings: "{not json" })).toEqual({ ok: false, error: "The settings could not be read. Reload the page and try again." });
    expect(widgets.saveProductReviewsSettings).not.toHaveBeenCalled();
  });

  it("loads the saved settings, the Pro layout entitlement and the store's own preview data", async () => {
    const data = await loader({ request: new Request("https://example.com/app/widgets/product-reviews"), params: {}, context: {} } as never);

    expect(data).toEqual({ settings: { showGallery: true }, canUseAdvancedLayout: false, preview: null });
    expect(previewMock).toHaveBeenCalledWith("store_1", true);
  });
});
