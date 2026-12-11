// Emails about storefront questions: the merchant's new-question alert and the shopper's
// "your question was answered" email. Pinned: who receives each, that unsubscribed shoppers are
// never emailed, that the asker's address stays out of the body, and that neither ever throws.
import { beforeEach, describe, expect, it, vi } from "vitest";

let questionRow: Record<string, unknown> | null;
let suppressed: boolean;

vi.mock("../db.server", () => ({
  default: { question: { findFirst: vi.fn(async () => questionRow) } },
}));
vi.mock("./emailSuppression.server", () => ({
  emailSuppressionService: { isSuppressed: vi.fn(async () => suppressed) },
  buildUnsubscribeUrl: vi.fn((storeId: string, email: string) => `https://app.example/unsubscribe?store=${storeId}&email=${email}`),
}));
const sendEmail = vi.fn<(request: Record<string, string>) => Promise<object>>(async () => ({}));
vi.mock("./notifications/provider.server", () => ({ getEmailProvider: () => ({ sendEmail }) }));

const { sendNewQuestionAlert, sendQuestionAnsweredEmail, adminQuestionsUrl, storefrontProductUrl } = await import(
  "./questionNotifications.server"
);

const STORE = {
  name: "Verve Online",
  domain: "verveonline.myshopify.com",
  slug: "verveonline",
  newReviewNotifyEnabled: true,
  newReviewNotifyEmail: "owner@verve.example",
  contactEmail: "hello@verve.example",
};

beforeEach(() => {
  vi.clearAllMocks();
  suppressed = false;
  questionRow = {
    askerName: "Dana",
    askerEmail: "dana@example.com",
    body: "Is it dishwasher safe?",
    answer: "Yes, on the top rack.",
    productTitle: "Stoneware Mug",
    product: { name: "Stoneware Mug", handle: "stoneware-mug" },
    store: STORE,
  };
});

describe("the merchant's new-question alert", () => {
  it("goes to the new-review inbox, links to the Questions screen and replies to the asker", async () => {
    expect(await sendNewQuestionAlert("store_1", "q_1")).toBe(true);

    const sent = sendEmail.mock.calls[0][0];
    expect(sent.to).toBe("owner@verve.example");
    expect(sent.replyTo).toBe("dana@example.com");
    expect(sent.subject).toBe("New question about Stoneware Mug");
    expect(sent.html).toContain("https://admin.shopify.com/store/verveonline/apps/imagyn-reviews/app/questions");
    // The asker's address is a header for the merchant, never part of the message.
    expect(sent.html).not.toContain("dana@example.com");
  });

  it("is not sent while the merchant has new-submission emails off", async () => {
    questionRow = { ...questionRow, store: { ...STORE, newReviewNotifyEnabled: false } };
    expect(await sendNewQuestionAlert("store_1", "q_1")).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("never throws when the provider fails", async () => {
    sendEmail.mockRejectedValueOnce(new Error("provider down"));
    expect(await sendNewQuestionAlert("store_1", "q_1")).toBe(false);
  });
});

describe("the shopper's answered email", () => {
  it("sends once per question, from the store, with the answer, a product link and unsubscribe", async () => {
    expect(await sendQuestionAnsweredEmail("store_1", "q_1")).toBe("sent");

    const sent = sendEmail.mock.calls[0][0];
    expect(sent.to).toBe("dana@example.com");
    expect(sent.fromName).toBe("Verve Online");
    expect(sent.subject).toBe("Your question about Stoneware Mug was answered");
    expect(sent.html).toContain("Yes, on the top rack.");
    expect(sent.html).toContain("https://verveonline.myshopify.com/products/stoneware-mug");
    expect(sent.html).toContain("Unsubscribe");
    expect(sent.listUnsubscribeUrl).toContain("/unsubscribe?store=store_1");
    expect(sent.idempotencyKey).toBe("question-answered-q_1");
  });

  it("never emails a shopper who unsubscribed from this store", async () => {
    suppressed = true;
    expect(await sendQuestionAnsweredEmail("store_1", "q_1")).toBe("unsubscribed");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing when the shopper left no email", async () => {
    questionRow = { ...questionRow, askerEmail: null };
    expect(await sendQuestionAnsweredEmail("store_1", "q_1")).toBe("no_email");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing for a question that has no answer", async () => {
    questionRow = { ...questionRow, answer: null };
    expect(await sendQuestionAnsweredEmail("store_1", "q_1")).toBe("failed");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("reports a failed send instead of throwing", async () => {
    sendEmail.mockRejectedValueOnce(new Error("provider down"));
    expect(await sendQuestionAnsweredEmail("store_1", "q_1")).toBe("failed");
  });
});

describe("links", () => {
  it("builds the admin and product links from the shop domain", () => {
    expect(adminQuestionsUrl("verveonline.myshopify.com")).toBe(
      "https://admin.shopify.com/store/verveonline/apps/imagyn-reviews/app/questions",
    );
    expect(storefrontProductUrl("verveonline.myshopify.com", "mug & cup")).toBe(
      "https://verveonline.myshopify.com/products/mug%20%26%20cup",
    );
    expect(storefrontProductUrl("verveonline.myshopify.com", null)).toBe("https://verveonline.myshopify.com");
  });
});
