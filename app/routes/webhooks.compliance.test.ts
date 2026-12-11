// Shopify's GDPR compliance webhooks (webhooks.compliance.tsx). Pinned here: storefront
// questions are covered alongside reviews and review requests — a customer who asked a question
// is found by a data request and loses their name and email on redaction, while the question
// and its answer (the merchant's product content) stay.
import { beforeEach, describe, expect, it, vi } from "vitest";

let topic: string;
const payload = { shop_id: 1, customer: { id: 42, email: "Dana@Example.com" } };

vi.mock("../shopify.server", () => ({
  authenticate: { webhook: vi.fn(async () => ({ shop: "verveonline.myshopify.com", topic, payload })) },
}));
vi.mock("../services/store.server", () => ({
  getSlug: (shop: string) => shop.replace(/\.myshopify\.com$/, ""),
  getStoreBySlug: vi.fn(async () => ({ id: "store_1" })),
  deleteStore: vi.fn(),
}));
const recordDataAccess = vi.fn(async () => undefined);
vi.mock("../services/auditLog.server", () => ({ recordDataAccess }));

const db = {
  review: { findMany: vi.fn(async () => [{ id: "r_1" }]), updateMany: vi.fn(async () => ({ count: 1 })) },
  reviewRequest: { findMany: vi.fn(async () => []), updateMany: vi.fn(async () => ({ count: 0 })) },
  question: { findMany: vi.fn(async () => [{ id: "q_1" }, { id: "q_2" }]), updateMany: vi.fn(async () => ({ count: 2 })) },
  session: { deleteMany: vi.fn() },
};
vi.mock("../db.server", () => ({ default: db }));

const { action } = await import("./webhooks.compliance");

function deliver() {
  return action({ request: new Request("https://example.com/webhooks/compliance", { method: "POST" }), params: {}, context: {} } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

describe("customers/data_request", () => {
  it("counts the customer's storefront questions, matching their email in any case", async () => {
    topic = "CUSTOMERS_DATA_REQUEST";
    await deliver();

    expect(db.question.findMany).toHaveBeenCalledWith({
      where: { storeId: "store_1", askerEmail: { equals: "Dana@Example.com", mode: "insensitive" } },
      select: { id: true },
    });
    expect(recordDataAccess).toHaveBeenCalledWith(
      expect.objectContaining({ detail: "1 review(s), 0 review request(s), 2 question(s) on file", success: true }),
    );
  });
});

describe("customers/redact", () => {
  it("removes the asker's name and email from their questions, keeping the question and answer", async () => {
    topic = "CUSTOMERS_REDACT";
    await deliver();

    expect(db.question.updateMany).toHaveBeenCalledWith({
      where: { storeId: "store_1", askerEmail: { equals: "Dana@Example.com", mode: "insensitive" } },
      data: { askerEmail: null, askerName: "Redacted customer" },
    });
    expect(recordDataAccess).toHaveBeenCalledWith(
      expect.objectContaining({ detail: "redacted 1 review(s), 0 review request(s), 2 question(s)", success: true }),
    );
  });
});
