// The contract between the Publishing & moderation screens and their action — see
// app.reviews.actionContract.test.ts for why these exist. Covers the storefront-review policy
// added 2026-12-12 alongside the existing save.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "store.myshopify.com" }, admin: {} })),
}));

const store = {
  getOrCreateStore: vi.fn(async () => ({ id: "store_1", webReviewPolicy: "everyone", webReviewEmailConfirmation: false })),
  updateModerationSettings: vi.fn(async () => ({})),
  updateNewReviewNotificationSettings: vi.fn(async () => ({})),
};
vi.mock("../services/store.server", () => store);
vi.mock("../services/moderationRules.server", () => ({ getModerationSettings: vi.fn() }));
vi.mock("../services/reviewNotifications.server", () => ({ getNewReviewNotificationSettings: vi.fn() }));

const moderation = await import("./app.settings.moderation");

const BASE = {
  _intent: "save-moderation",
  moderationRulesEnabled: "true",
  moderationMinRating: "4",
  moderationRequireVerified: "false",
  moderationHoldLinks: "true",
  moderationHoldProfanity: "true",
  moderationBannedWords: "",
  moderationNotifyOnHold: "false",
  moderationNotifyEmail: "",
  newReviewNotifyEnabled: "false",
  newReviewNotifyEmail: "",
};

function post(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return moderation.action({
    request: new Request("https://example.com/app/settings/moderation", { method: "POST", body: formData }),
    params: {},
    context: {},
  } as never);
}

beforeEach(() => vi.clearAllMocks());

describe("app.settings.moderation action — storefront reviews", () => {
  it("saves the policy and the confirmation setting with the rest", async () => {
    const result = await post({ ...BASE, webReviewPolicy: "confirmed_buyers", webReviewEmailConfirmation: "true" });

    expect(result).toEqual({ ok: true, message: "Settings saved." });
    expect(store.updateModerationSettings).toHaveBeenCalledWith(
      "store_1",
      expect.objectContaining({ webReviewPolicy: "confirmed_buyers", webReviewEmailConfirmation: true }),
    );
  });

  it("never stores an unknown policy", async () => {
    await post({ ...BASE, webReviewPolicy: "anyone-at-all", webReviewEmailConfirmation: "false" });
    expect(store.updateModerationSettings).toHaveBeenCalledWith("store_1", expect.objectContaining({ webReviewPolicy: "everyone" }));
  });

  it("leaves the policy alone when a form does not send it", async () => {
    await post(BASE);
    const saved = (store.updateModerationSettings.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(saved).not.toHaveProperty("webReviewPolicy");
    expect(saved).not.toHaveProperty("webReviewEmailConfirmation");
  });
});
