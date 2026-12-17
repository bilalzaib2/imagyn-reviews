// The contract between Brand Studio and its action, for the intent the rebuilt screen added:
// setPoweredBy switches the storefront's "Powered by Imagyn Reviews" badge. Hiding it is Pro.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POWERED_BY_DEFAULT_FROM } from "../services/storefrontBranding.server";

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "store.myshopify.com" }, admin: {} })),
}));
const store = { id: "store_1", plan: "starter", createdAt: POWERED_BY_DEFAULT_FROM };
vi.mock("../services/store.server", () => ({ getOrCreateStore: vi.fn(async () => store) }));
let canUseCustomBranding = false;
vi.mock("../services/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/permissions")>()),
  getStorePermissions: vi.fn(async () => ({ canUseCustomBranding })),
}));
const setPoweredByPreference = vi.fn(async (_storeId: string, poweredBy: "default" | "show" | "hide") => ({ branding: { poweredBy } }));
vi.mock("../services/widget.server", () => ({ setPoweredByPreference, getStorefrontWidgetCustomization: vi.fn() }));

const { action } = await import("./app.appearance");

function post(body: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(body)) formData.set(key, value);
  return action({ request: new Request("https://example.com/app/appearance", { method: "POST", body: formData }), params: {}, context: {} } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  canUseCustomBranding = false;
  store.plan = "starter";
});

describe("app.appearance — setPoweredBy", () => {
  it("hides the badge on Pro", async () => {
    canUseCustomBranding = true;
    store.plan = "growth";
    expect(await post({ _intent: "setPoweredBy", show: "false" })).toEqual({ ok: true, intent: "setPoweredBy", showing: false });
    expect(setPoweredByPreference).toHaveBeenCalledWith("store_1", "hide");
  });

  it("returns a Free store to the default instead of hiding, so a new Free store keeps it", async () => {
    expect(await post({ _intent: "setPoweredBy", show: "false" })).toEqual({ ok: true, intent: "setPoweredBy", showing: true });
    expect(setPoweredByPreference).toHaveBeenCalledWith("store_1", "default");
  });

  it("shows it on any plan", async () => {
    expect(await post({ _intent: "setPoweredBy", show: "true" })).toEqual({ ok: true, intent: "setPoweredBy", showing: true });
    expect(setPoweredByPreference).toHaveBeenCalledWith("store_1", "show");
  });
});
