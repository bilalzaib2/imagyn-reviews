// Storefront Questions & Answers (api.reviews.questions.tsx): what a shopper can read, what a
// shopper can send, and the protections around both — the merchant's on/off switch, the bot
// checks, the per-connection limit, and that the asker's email never reaches the storefront.
import { beforeEach, describe, expect, it, vi } from "vitest";

let store: { id: string; name: string } | null;
let enabled: boolean;
let product: { id: string; name: string } | null;

vi.mock("../shopify.server", () => ({
  authenticate: { public: { appProxy: vi.fn(async () => ({ admin: {} })) } },
}));
vi.mock("../services/store.server", () => ({ getStoreBySlug: vi.fn(async () => store) }));
const getProductMock = vi.fn(async () => product);
const syncProductMock = vi.fn(async () => product);
vi.mock("../services/product.server", () => ({
  getProductForStoreByShopifyId: getProductMock,
  getOrSyncProductForStoreByShopifyId: syncProductMock,
}));
vi.mock("../services/widget.server", () => ({
  getStorefrontWidgetCustomization: vi.fn(async () => ({ productQuestions: { enabled } })),
  getStorefrontWidgetSettings: vi.fn(),
}));

const createQuestionMock = vi.fn<(storeId: string, input: Record<string, unknown>) => Promise<{ id: string; status: string }>>(
  async () => ({ id: "q_1", status: "PENDING" }),
);
const getPublicQuestionsMock = vi.fn(async () => ({
  questions: [
    {
      id: "q_1",
      askerName: "Dana",
      body: "Is it dishwasher safe?",
      answer: "Yes, top rack.",
      answeredAt: new Date("2026-12-01T00:00:00Z"),
      createdAt: new Date("2026-11-30T00:00:00Z"),
    },
  ],
  total: 1,
  hasMore: false,
}));
vi.mock("../services/question.server", () => ({
  createQuestion: createQuestionMock,
  getPublicQuestions: getPublicQuestionsMock,
  countPublicQuestions: vi.fn(),
}));
const alertMock = vi.fn(async () => true);
vi.mock("../services/questionNotifications.server", () => ({ sendNewQuestionAlert: alertMock }));
const throttleMock = vi.fn(async () => ({ allowed: true }));
vi.mock("../services/reviewSubmissionThrottle.server", () => ({ checkAndRecordSubmission: throttleMock }));

// api.reviews.tsx supplies the shared helpers (json, the bot check); its own dependencies are
// stubbed so importing it touches nothing real.
vi.mock("../services/review.server", () => ({}));
vi.mock("../services/reviewMedia.server", () => ({}));
vi.mock("../services/productGroup.server", () => ({}));
vi.mock("../services/aiSummary.server", () => ({}));
vi.mock("../services/appearance.server", () => ({}));
vi.mock("../services/permissions", () => ({}));
vi.mock("../services/moderationRules.server", () => ({}));
vi.mock("../services/reviewNotifications.server", () => ({}));
vi.mock("../services/structuredData/sync.server", () => ({}));
vi.mock("../services/reviewVerification.server", () => ({}));
vi.mock("../db.server", () => ({ default: {} }));

const { loader, action } = await import("./api.reviews.questions");

const SHOP = "https://example.com/apps/reviews/questions?shop=verve.myshopify.com";

async function get(query: string) {
  const response = (await loader({ request: new Request(`${SHOP}&${query}`), params: {}, context: {} } as never)) as Response;
  return { status: response.status, body: await response.json() };
}

async function ask(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries({
    productId: "7797228798035",
    askerName: "Dana",
    askerEmail: "Dana@Example.com",
    body: "Is it dishwasher safe?",
    elapsedMs: "30000",
    ...fields,
  })) {
    body.set(key, value);
  }
  const response = (await action({ request: new Request(SHOP, { method: "POST", body }), params: {}, context: {} } as never)) as Response;
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  vi.clearAllMocks();
  store = { id: "store_1", name: "Verve Online" };
  enabled = true;
  product = { id: "prod_1", name: "Stoneware Mug" };
});

describe("reading questions", () => {
  it("returns this product's published, answered questions, without any email", async () => {
    const { status, body } = await get("productId=7797228798035&offset=10&limit=10");

    expect(status).toBe(200);
    expect(getPublicQuestionsMock).toHaveBeenCalledWith("store_1", "prod_1", { offset: 10, limit: 10 });
    expect(body).toMatchObject({ ok: true, enabled: true, storeName: "Verve Online", total: 1, hasMore: false });
    expect(Object.keys(body.questions[0]).sort()).toEqual(["answer", "answeredAt", "askerName", "body", "createdAt", "id"]);
  });

  it("answers 'off' and reads nothing while the merchant has questions switched off", async () => {
    enabled = false;
    const { body } = await get("productId=7797228798035");

    expect(body).toEqual({ ok: true, enabled: false, questions: [], total: 0, hasMore: false });
    expect(getProductMock).not.toHaveBeenCalled();
  });

  it("never syncs a product from Shopify just to say it has no questions", async () => {
    product = null;
    const { body } = await get("productId=7797228798035");

    expect(body).toMatchObject({ ok: true, enabled: true, questions: [], total: 0 });
    expect(syncProductMock).not.toHaveBeenCalled();
  });

  it("needs a product", async () => {
    expect((await get("x=1")).status).toBe(400);
  });
});

describe("asking a question", () => {
  it("stores it as pending, lower-cases the email, alerts the merchant and says an email will follow", async () => {
    const { status, body } = await ask({});

    expect(status).toBe(201);
    expect(createQuestionMock).toHaveBeenCalledWith("store_1", {
      productId: "prod_1",
      productTitle: "Stoneware Mug",
      askerName: "Dana",
      askerEmail: "dana@example.com",
      body: "Is it dishwasher safe?",
    });
    expect(throttleMock).toHaveBeenCalledWith("store_1", expect.any(Request), "question");
    expect(alertMock).toHaveBeenCalledWith("store_1", "q_1");
    expect(body).toEqual({ ok: true, question: { id: "q_1", status: "PENDING" }, notifyByEmail: true });
  });

  it("accepts a question without an email, and promises no email", async () => {
    const { body } = await ask({ askerEmail: "" });

    expect(createQuestionMock.mock.calls[0][1]).toMatchObject({ askerEmail: null });
    expect(body.notifyByEmail).toBe(false);
  });

  it.each([
    ["the hidden field is filled", { website: "spam.example" }],
    ["the form was sent faster than a person can type", { elapsedMs: "300" }],
  ])("stores nothing, and answers like a success, when %s", async (_label, fields) => {
    const { status, body } = await ask(fields);

    expect(status).toBe(201);
    expect(body.question.id).toBe("");
    expect(createQuestionMock).not.toHaveBeenCalled();
    expect(throttleMock).not.toHaveBeenCalled();
  });

  it.each([
    ["no name", { askerName: "" }, "Please enter your name."],
    ["no question", { body: " " }, "Please write your question."],
    ["a malformed email", { askerEmail: "dana@" }, "Please enter a valid email address, or leave it empty."],
    ["a question that is too long", { body: "x".repeat(2001) }, "at most 2000 characters"],
  ])("refuses %s", async (_label, fields, message) => {
    const { status, body } = await ask(fields);

    expect(status).toBe(400);
    expect(body.error).toContain(message);
    expect(createQuestionMock).not.toHaveBeenCalled();
  });

  it("refuses while the merchant has questions switched off", async () => {
    enabled = false;
    const { status } = await ask({});

    expect(status).toBe(403);
    expect(createQuestionMock).not.toHaveBeenCalled();
  });

  it("refuses once a connection has asked too often", async () => {
    throttleMock.mockResolvedValueOnce({ allowed: false });
    const { status } = await ask({});

    expect(status).toBe(429);
    expect(createQuestionMock).not.toHaveBeenCalled();
  });

  it("refuses a product that is not this store's", async () => {
    product = null;
    expect((await ask({})).status).toBe(404);
  });

  it("only accepts POST", async () => {
    const response = (await action({ request: new Request(SHOP, { method: "PUT" }), params: {}, context: {} } as never)) as Response;
    expect(response.status).toBe(405);
  });
});
