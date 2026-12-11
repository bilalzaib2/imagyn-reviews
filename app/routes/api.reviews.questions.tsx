import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { getOrSyncProductForStoreByShopifyId, getProductForStoreByShopifyId } from "../services/product.server";
import { createQuestion, getPublicQuestions } from "../services/question.server";
import { sendNewQuestionAlert } from "../services/questionNotifications.server";
import { checkAndRecordSubmission } from "../services/reviewSubmissionThrottle.server";
import { getStoreBySlug } from "../services/store.server";
import { getStorefrontWidgetCustomization } from "../services/widget.server";
import { isHeaderSafeAddress } from "../services/emailSenderIdentity.shared";
import { isAutomatedSubmission, isPreflight, json, preflightResponse, storeSlugFromShop } from "./api.reviews";

// Storefront Questions & Answers, behind the app proxy (/apps/reviews/questions).
//
//   GET   published, answered questions for one product, a page at a time
//   POST  a shopper's question, held until the merchant answers it
//
// Both answer only while the merchant has switched storefront questions on (Reviews →
// Questions in the app). Off is the default, so this endpoint changes nothing on a store that
// has not opted in. The asker's email is never returned; it is used only to tell them when the
// question is answered (questionNotifications.server.ts) and is redacted with the rest of a
// customer's data (webhooks.compliance.tsx).

const NAME_MAX_LENGTH = 120;
const BODY_MIN_LENGTH = 3;
const BODY_MAX_LENGTH = 2000;

async function resolveStore(request: Request) {
  const url = new URL(request.url);
  // `shop` is covered by the app proxy signature checked by the caller, so it is trusted.
  const shop = url.searchParams.get("shop")?.trim() || "";
  if (!shop) return null;
  return getStoreBySlug(storeSlugFromShop(shop));
}

async function questionsEnabled(storeId: string): Promise<boolean> {
  const customization = await getStorefrontWidgetCustomization(storeId);
  return customization.productQuestions.enabled;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (isPreflight(request)) return preflightResponse();

  await authenticate.public.appProxy(request);

  const url = new URL(request.url);
  const productId = url.searchParams.get("productId")?.trim() || "";
  const offset = Number(url.searchParams.get("offset")) || 0;
  const limit = Number(url.searchParams.get("limit")) || undefined;

  if (!productId) return json({ ok: false, error: "productId is required." }, { status: 400 });

  const store = await resolveStore(request);
  if (!store) return json({ ok: false, error: "Shop not found." }, { status: 404 });

  if (!(await questionsEnabled(store.id))) {
    return json({ ok: true, enabled: false, questions: [], total: 0, hasMore: false });
  }

  // Read only: a product this app has never seen cannot have questions yet, so there is no
  // reason to sync it from Shopify just to answer "none".
  const product = await getProductForStoreByShopifyId(productId, store.id);
  if (!product) return json({ ok: true, enabled: true, storeName: store.name, questions: [], total: 0, hasMore: false });

  const page = await getPublicQuestions(store.id, product.id, { offset, limit });

  return json({
    ok: true,
    enabled: true,
    storeName: store.name,
    questions: page.questions.map((question) => ({
      id: question.id,
      askerName: question.askerName,
      body: question.body,
      answer: question.answer,
      answeredAt: question.answeredAt,
      createdAt: question.createdAt,
    })),
    total: page.total,
    hasMore: page.hasMore,
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  if (isPreflight(request)) return preflightResponse();
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, { status: 405 });

  // Throws a 400 Response unless Shopify's app proxy forwarded and signed the request.
  const { admin } = await authenticate.public.appProxy(request);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ ok: false, error: "Invalid form submission." }, { status: 400 });
  }
  const field = (name: string) => String(formData.get(name) ?? "").trim();

  // Same bot check as the review form: a hidden field a person never fills, and a form nobody
  // completes in under two seconds. Answered exactly like a success, and nothing is stored.
  if (isAutomatedSubmission(field("website"), formData.get("elapsedMs"))) {
    return json({ ok: true, question: { id: "", status: "PENDING" }, notifyByEmail: false }, { status: 201 });
  }

  const productId = field("productId");
  const askerName = field("askerName");
  const askerEmail = field("askerEmail").toLowerCase();
  const body = field("body");

  const errors: string[] = [];
  if (!productId) errors.push("Product ID is required.");
  if (!askerName) errors.push("Please enter your name.");
  if (askerName.length > NAME_MAX_LENGTH) errors.push(`Your name can be at most ${NAME_MAX_LENGTH} characters.`);
  if (body.length < BODY_MIN_LENGTH) errors.push("Please write your question.");
  if (body.length > BODY_MAX_LENGTH) errors.push(`Your question can be at most ${BODY_MAX_LENGTH} characters.`);
  if (askerEmail && !isHeaderSafeAddress(askerEmail)) errors.push("Please enter a valid email address, or leave it empty.");
  if (errors.length > 0) return json({ ok: false, error: errors.join(" ") }, { status: 400 });

  const store = await resolveStore(request);
  if (!store) return json({ ok: false, error: "Shop not found." }, { status: 404 });

  if (!(await questionsEnabled(store.id))) {
    return json({ ok: false, error: "This store isn't taking questions right now." }, { status: 403 });
  }

  const product = await getOrSyncProductForStoreByShopifyId(productId, store.id, admin);
  if (!product) return json({ ok: false, error: "Product not found for this shop." }, { status: 404 });

  const throttle = await checkAndRecordSubmission(store.id, request, "question");
  if (!throttle.allowed) {
    return json({ ok: false, error: "Too many questions from this connection. Please try again later." }, { status: 429 });
  }

  try {
    const question = await createQuestion(store.id, {
      productId: product.id,
      productTitle: product.name,
      askerName,
      askerEmail: askerEmail || null,
      body,
    });

    // Fire-and-forget: the question is saved whether or not the merchant's alert goes out.
    void sendNewQuestionAlert(store.id, question.id);

    return json(
      { ok: true, question: { id: question.id, status: question.status }, notifyByEmail: Boolean(askerEmail) },
      { status: 201 },
    );
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Your question could not be sent." }, { status: 400 });
  }
};
