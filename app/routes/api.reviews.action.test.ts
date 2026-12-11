// The storefront review form's submission (api.reviews.tsx action): the store's web-review
// policy, the email-confirmation path, and that spam and moderation protections still apply.
import { beforeEach, describe, expect, it, vi } from "vitest";

let store: { id: string; name: string; domain: string; webReviewPolicy: string; webReviewEmailConfirmation: boolean };
let decision: { autoApprove: boolean; moderationStatus: string | null; moderationReason: string | null };

vi.mock("../shopify.server", () => ({
  authenticate: { public: { appProxy: vi.fn(async () => ({ admin: {} })) } },
}));
vi.mock("../services/store.server", () => ({ getStoreBySlug: vi.fn(async () => store) }));
vi.mock("../services/product.server", () => ({
  getOrSyncProductForStoreByShopifyId: vi.fn(async () => ({ id: "prod_1", name: "Stoneware Mug" })),
}));
vi.mock("../services/productGroup.server", () => ({ getGroupedProductIds: vi.fn(async (id: string) => [id]) }));

const createReviewMock = vi.fn(async (_storeId: string, data: Record<string, unknown>) => ({
  id: "rev_1",
  status: data.autoApprove ? "APPROVED" : "PENDING",
  createdAt: new Date(),
  productId: "prod_1",
}));
vi.mock("../services/review.server", () => ({
  createReview: createReviewMock,
  getProductReviews: vi.fn(),
  getPublicReviewSummary: vi.fn(),
  getVisitorVotes: vi.fn(),
  rankByHelpfulness: vi.fn(),
  getStorefrontProductReviewPage: vi.fn(),
  parseStorefrontReviewFilter: vi.fn(),
  parseStorefrontReviewSort: vi.fn(),
}));
vi.mock("../services/reviewMedia.server", () => ({
  getProductMediaGallery: vi.fn(),
  readImageFilesFromFormData: vi.fn(async () => []),
  readVideoFilesFromFormData: vi.fn(async () => []),
  uploadReviewImages: vi.fn(),
  uploadReviewVideos: vi.fn(),
}));
vi.mock("../services/widget.server", () => ({ getStorefrontWidgetSettings: vi.fn(), getStorefrontWidgetCustomization: vi.fn() }));
vi.mock("../services/aiSummary.server", () => ({ getAiSummary: vi.fn() }));
vi.mock("../services/appearance.server", () => ({ getStorefrontAppearance: vi.fn() }));
vi.mock("../services/permissions", () => ({ getStorePermissions: vi.fn() }));
vi.mock("../services/moderationRules.server", () => ({
  evaluateReview: vi.fn(() => decision),
  getModerationSettings: vi.fn(async () => ({ notifyOnHold: false, notifyEmail: null })),
  sendHeldReviewNotification: vi.fn(),
}));
vi.mock("../services/reviewNotifications.server", () => ({ sendNewReviewNotification: vi.fn() }));
const throttleMock = vi.fn(async () => ({ allowed: true }));
vi.mock("../services/reviewSubmissionThrottle.server", () => ({ checkAndRecordSubmission: throttleMock }));
vi.mock("../services/structuredData/sync.server", () => ({ syncProductStructuredDataInBackground: vi.fn() }));

const sendConfirmationMock = vi.fn(async () => true);
vi.mock("../services/reviewVerification.server", async () => {
  const actual = await vi.importActual<typeof import("../services/reviewVerification.server")>("../services/reviewVerification.server");
  return {
    AWAITING_CONFIRMATION: actual.AWAITING_CONFIRMATION,
    shouldRequestConfirmation: actual.shouldRequestConfirmation,
    sendReviewConfirmationEmail: sendConfirmationMock,
  };
});
vi.mock("../db.server", () => ({ default: {} }));

const { action } = await import("./api.reviews");

function submit(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries({
    productId: "7797228798035",
    rating: "5",
    customerName: "Sam",
    content: "Lovely mug.",
    elapsedMs: "30000",
    ...fields,
  })) {
    body.set(key, value);
  }
  return action({
    request: new Request("https://example.com/apps/reviews?shop=verve.myshopify.com", { method: "POST", body }),
  } as never);
}

beforeEach(() => {
  store = { id: "store_1", name: "Verve", domain: "verve.myshopify.com", webReviewPolicy: "everyone", webReviewEmailConfirmation: false };
  decision = { autoApprove: true, moderationStatus: "auto_approved", moderationReason: null };
  createReviewMock.mockClear();
  sendConfirmationMock.mockClear();
  throttleMock.mockClear();
});

describe("who may write a storefront review", () => {
  it("everyone: published by the Moderation Rules as before, and never verified", async () => {
    const response = await submit({});
    expect(response.status).toBe(201);
    const data = createReviewMock.mock.calls[0][1];
    expect(data.autoApprove).toBe(true);
    expect(data).not.toHaveProperty("verification");
    expect(sendConfirmationMock).not.toHaveBeenCalled();
  });

  it("off: refused on the server, whatever the widget shows", async () => {
    store.webReviewPolicy = "off";
    const response = await submit({ customerEmail: "sam@example.com" });
    expect(response.status).toBe(403);
    expect(createReviewMock).not.toHaveBeenCalled();
  });

  it("confirmed buyers: an email is required", async () => {
    store.webReviewPolicy = "confirmed_buyers";
    const response = await submit({});
    expect(response.status).toBe(400);
    expect(createReviewMock).not.toHaveBeenCalled();
  });

  it("confirmed buyers: held until confirmed, even when the rules would publish it, and a confirmation is sent", async () => {
    store.webReviewPolicy = "confirmed_buyers";
    const response = await submit({ customerEmail: "sam@example.com" });
    const body = await response.json();

    const data = createReviewMock.mock.calls[0][1];
    expect(data.autoApprove).toBe(false);
    expect(data.moderationStatus).toBe("awaiting_confirmation");
    expect(sendConfirmationMock).toHaveBeenCalledWith(expect.objectContaining({ reviewId: "rev_1", email: "sam@example.com" }));
    expect(body.confirmation).toEqual({ emailSent: true, required: true });
  });

  it("everyone with confirmation on: published as usual, and a confirmation is sent when an email was given", async () => {
    store.webReviewEmailConfirmation = true;
    await submit({ customerEmail: "sam@example.com" });
    expect(createReviewMock.mock.calls[0][1].autoApprove).toBe(true);
    expect(sendConfirmationMock).toHaveBeenCalledTimes(1);

    sendConfirmationMock.mockClear();
    await submit({});
    expect(sendConfirmationMock).not.toHaveBeenCalled();
  });
});

describe("protections still apply under every policy", () => {
  it("a bot-filled form is discarded before the policy is even read", async () => {
    store.webReviewPolicy = "confirmed_buyers";
    const response = await submit({ website: "https://spam.example", customerEmail: "bot@example.com" });
    expect(response.status).toBe(201);
    expect(createReviewMock).not.toHaveBeenCalled();
    expect(sendConfirmationMock).not.toHaveBeenCalled();
  });

  it("the per-connection throttle still applies", async () => {
    store.webReviewPolicy = "confirmed_buyers";
    throttleMock.mockResolvedValueOnce({ allowed: false });
    const response = await submit({ customerEmail: "sam@example.com" });
    expect(response.status).toBe(429);
    expect(createReviewMock).not.toHaveBeenCalled();
  });
});
