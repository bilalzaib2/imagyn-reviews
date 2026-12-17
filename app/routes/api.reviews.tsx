import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { isRewardedReview, ReviewStatus } from "../services/review.shared";
import {
  createReview,
  getProductReviews,
  getPublicReviewSummary,
  getVisitorVotes,
  rankByHelpfulness,
  getStorefrontProductReviewPage,
  parseStorefrontReviewFilter,
  parseStorefrontReviewSort,
} from "../services/review.server";
import {
  getProductMediaGallery,
  readImageFilesFromFormData,
  readVideoFilesFromFormData,
  uploadReviewImages,
  uploadReviewVideos,
} from "../services/reviewMedia.server";
import { getOrSyncProductForStoreByShopifyId } from "../services/product.server";
import { getGroupedProductIds } from "../services/productGroup.server";
import { countPublicQuestions } from "../services/question.server";
import { storefrontProductReviewsSettings } from "../services/productReviewsSettings.shared";
import { getStoreBySlug } from "../services/store.server";
import { getStorefrontWidgetSettings, getStorefrontWidgetCustomization } from "../services/widget.server";
import { storefrontShowsPoweredBy } from "../services/storefrontBranding.server";
import { getAiSummary } from "../services/aiSummary.server";
import { getStorefrontAppearance } from "../services/appearance.server";
import { getStorePermissions } from "../services/permissions";
import { evaluateReview, getModerationSettings, sendHeldReviewNotification } from "../services/moderationRules.server";
import { sendNewReviewNotification } from "../services/reviewNotifications.server";
import { checkAndRecordSubmission } from "../services/reviewSubmissionThrottle.server";
import { syncProductStructuredDataInBackground } from "../services/structuredData/sync.server";
import { parseWebReviewPolicy } from "../services/reviewVerification.shared";
import {
  AWAITING_CONFIRMATION,
  sendReviewConfirmationEmail,
  shouldRequestConfirmation,
} from "../services/reviewVerification.server";

// Shared with api.reviews.batch.tsx so the two public review endpoints respond identically.
export function json(data: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      ...(init?.headers ?? {}),
    },
  });
}

export function storeSlugFromShop(shop: string) {
  return shop.replace(".myshopify.com", "");
}

// A cross-origin POST with a JSON body is not a CORS "simple request," so the browser
// sends an OPTIONS preflight first. React Router dispatches OPTIONS to the loader (it's
// not a mutation method), so both loader and action short-circuit it the same way.
export function isPreflight(request: Request) {
  return request.method === "OPTIONS";
}

export function preflightResponse() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

function serializeMedia(media: { id: string; type: string; url: string; thumbnailUrl: string | null; width: number | null; height: number | null }) {
  return {
    id: media.id,
    type: media.type,
    url: media.url,
    thumbnailUrl: media.thumbnailUrl,
    width: media.width,
    height: media.height,
  };
}

// Public, unauthenticated read for the storefront widget: shop + productId identify the
// tenant/product, only APPROVED reviews are ever returned, and only display-safe fields
// are included (no reviewerEmail/reviewerLocation).
export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (isPreflight(request)) {
    return preflightResponse();
  }

  // Throws a 400 Response when the request wasn't genuinely forwarded by Shopify's App
  // Proxy (missing/invalid signature) — this is what actually rejects non-Shopify traffic.
  // `admin` (present whenever a session exists for the shop — always true for an installed
  // app) is what getOrSyncProductForStoreByShopifyId below uses for its lazy single-product
  // fallback, the same way the action below already uses it for image uploads.
  const { admin } = await authenticate.public.appProxy(request);

  const url = new URL(request.url);
  // `shop` is one of the query params covered by the signature just verified above, so
  // it's now a trusted value, not client-supplied.
  const shop = url.searchParams.get("shop")?.trim() || "";
  const productId = url.searchParams.get("productId")?.trim() || "";
  // Client-generated anonymous id (or a real customer id later) — opaque to this endpoint,
  // only used to look up that visitor's own prior votes. Never trusted for anything else.
  const visitorId = url.searchParams.get("visitorId")?.trim() || "";
  const sort = url.searchParams.get("sort")?.trim() === "helpful" ? "helpful" : "recent";
  // Server-side paging, sent by reviews-widget.js since the widget learned to page (version
  // 114). A request without `offset` is an older cached script and gets the response it was
  // written for: the latest 50, paged in the browser.
  const paged = url.searchParams.has("offset");
  // An empty sort means "the store's default" (Widgets > Product Reviews), resolved once the
  // widget settings are read below. Scripts before version 118 always send one.
  const requestedSort = url.searchParams.get("sort")?.trim() || "";
  const pageFilter = parseStorefrontReviewFilter(url.searchParams.get("filter"));
  const pageOffset = Number(url.searchParams.get("offset")) || 0;
  const pageLimit = Number(url.searchParams.get("limit")) || 10;

  // `shop` is injected by Shopify on every proxied request, so in practice the only way to
  // reach this branch is a human opening /apps/reviews in a browser with no productId — which
  // merchants do when they are checking whether "the app proxy works". The old response was a
  // bare "shop and productId are required.", which reads like a broken integration rather
  // than "this is an API endpoint, not a page", and has been reported as a proxy outage more
  // than once.
  //
  // Still a 400, still mandatory: productId is NOT made optional here. Only the wording
  // changes, and only for the case a person is actually looking at.
  if (!shop || !productId) {
    return json(
      {
        ok: false,
        error: !shop
          ? "shop is required."
          : "productId is required. This endpoint serves the review widgets and is not a page you can open directly — the widget supplies productId automatically on a product page.",
      },
      { status: 400 },
    );
  }

  const store = await getStoreBySlug(storeSlugFromShop(shop));

  if (!store) {
    return json({ ok: false, error: "Shop not found." }, { status: 404 });
  }

  // Falls back to a lazy, on-demand single-product sync (see product.server.ts) when this
  // product hasn't been through a full-catalog sync yet — the fast path (already synced) is
  // unchanged: one DB read, no Shopify API call.
  const product = await getOrSyncProductForStoreByShopifyId(productId, store.id, admin);

  if (!product) {
    return json({ ok: false, error: "Product not found for this shop." }, { status: 404 });
  }

  // Resolved before the parallel batch below because getStorefrontWidgetSettings needs it to
  // decide whether to honor a Grid/Carousel layout (Pro-only — see permissions.ts's
  // canUseMultipleWidgetThemes and widget.server.ts's own comment on why this can't just be a
  // UI-hiding trick: Grid/Carousel is also selectable as a native Shopify Theme Editor block
  // setting, entirely outside our admin UI).
  const permissions = await getStorePermissions(store.id);

  // Product Grouping (Settings > Product Groups): when a merchant has grouped this product
  // with others (e.g. separate Shopify products for each color/size), a shopper sees reviews
  // left on any product in the group, not just this exact one. Returns [product.id] alone —
  // a single-element array behaving identically to the old plain productId — for the
  // overwhelming majority of products, which aren't grouped at all.
  const reviewProductIds = await getGroupedProductIds(product.id);

  // Read first: the merchant's default sort decides the first page. The Product Reviews
  // editor's settings (productReviewsSettings.shared.ts) are sent flat with the rest, normalized,
  // with the Pro layouts coerced for a Free store.
  const savedWidget = await getStorefrontWidgetSettings(store.id, product.id, "review-list", permissions.canUseMultipleWidgetThemes);
  const reviewsSettings = storefrontProductReviewsSettings(savedWidget.settings, permissions.canUseMultipleWidgetThemes);
  const widget = { ...savedWidget, settings: { ...savedWidget.settings, ...reviewsSettings } };
  const pageSort = parseStorefrontReviewSort(requestedSort || reviewsSettings.defaultSort);

  const [summary, result, aiSummary, gallery, appearance, customization] = await Promise.all([
    getPublicReviewSummary(reviewProductIds),
    paged
      ? getStorefrontProductReviewPage(reviewProductIds, { sort: pageSort, filter: pageFilter, offset: pageOffset, limit: pageLimit })
      : getProductReviews(reviewProductIds, { status: ReviewStatus.APPROVED, limit: 50 }),
    // Pure cache read — never triggers generation, so this can never slow down or block a
    // storefront page view. Returns null until a merchant has generated one at least once,
    // and is never even fetched when the merchant has this display surface turned off (see
    // Store.aiSummaryOnProductReviewsEnabled's own schema comment) — same "omit the data
    // entirely when disabled" convention api.reviews.store.tsx already uses.
    store.aiSummaryOnProductReviewsEnabled ? getAiSummary(product.id) : Promise.resolve(null),
    // The aggregated Media Gallery — every customer photo and video across the approved reviews
    // this block lists (the product and any product grouped with it), independent of which
    // review page/sort is showing. Nothing is sent when the merchant turned the gallery off.
    reviewsSettings.showGallery ? getProductMediaGallery(reviewProductIds) : Promise.resolve([]),
    // The centralized Appearance System's resolved tokens — every widget on this page
    // (this one, plus the Rating Badge fetching the same endpoint independently)
    // consumes the same resolved value. See imagyn-appearance.js. Surface key
    // "product_reviews" also covers the standalone Product AI Summary block, which hits
    // this exact same endpoint/request shape — see appearance.shared.ts's SurfaceKey.
    getStorefrontAppearance(store.id, "product_reviews"),
    getStorefrontWidgetCustomization(store.id),
  ]);

  const orderedReviews = paged || sort !== "helpful" ? result.reviews : rankByHelpfulness(result.reviews);
  const pagination =
    paged && "total" in result
      ? { offset: pageOffset, total: result.total, hasMore: result.hasMore, sort: pageSort, filter: pageFilter }
      : null;
  // Storefront Q&A (a tab in this block), only when the merchant has switched it on. The
  // questions themselves load from api.reviews.questions.tsx when the tab is opened; this is
  // just the count for the tab label, and costs a query only on stores that use it.
  const questions = customization.productQuestions.enabled
    ? { enabled: true, total: await countPublicQuestions(store.id, product.id) }
    : { enabled: false, total: 0 };

  const myVotes = await getVisitorVotes(
    orderedReviews.map((review) => review.id),
    visitorId,
  );

  return json({
    ok: true,
    summary,
    widget,
    // Consulted by reviews-widget.js before honoring a Grid/Carousel choice made directly in
    // the Shopify Theme Editor (a native block setting, entirely outside widget.settings —
    // see getStorefrontWidgetSettings's own comment) — the one enforcement point left once the
    // saved-widget-settings side is already coerced server-side above.
    permissions: { canUseAdvancedLayout: permissions.canUseMultipleWidgetThemes },
    // "Powered by Imagyn Reviews" under the widget (storefrontBranding.server.ts).
    branding: { poweredBy: storefrontShowsPoweredBy(store, customization.branding) },
    pagination,
    questions,
    // How the storefront form behaves (Store.webReviewPolicy): hidden when "off"; email required
    // and a confirmation note under "confirmed_buyers"; a confirmation note when emails go out.
    reviewForm: {
      policy: parseWebReviewPolicy(store.webReviewPolicy),
      confirmsEmail: parseWebReviewPolicy(store.webReviewPolicy) === "confirmed_buyers" || store.webReviewEmailConfirmation,
    },
    appearance,
    // positives/negatives are the stored "Loved" / "Could improve" lists generated with the
    // summary — shown only when the merchant turns them on (customization.productAiSummary).
    aiSummary: aiSummary
      ? {
          summary: aiSummary.summary,
          recommendation: aiSummary.recommendation,
          positives: aiSummary.positives,
          negatives: aiSummary.negatives,
          reviewCountUsed: aiSummary.reviewCountUsed,
        }
      : null,
    // The in-app settings of the blocks that read this endpoint (storefrontWidgets.shared.ts).
    customization: {
      ratingBadge: customization.ratingBadge,
      productAiSummary: customization.productAiSummary,
    },
    gallery: gallery.map((item) => ({
      id: item.id,
      reviewId: item.reviewId,
      url: item.url,
      thumbnailUrl: item.thumbnailUrl,
      width: item.width,
      height: item.height,
      type: item.type,
    })),
    reviews: orderedReviews.map((review) => ({
      id: review.id,
      reviewerName: review.reviewerName,
      // Public trust signal only — never expose reviewerEmail/reviewerLocation here (see
      // this loader's own header comment on why only display-safe fields are included).
      verifiedPurchase: review.verifiedPurchase,
      // Disclosed to shoppers: this review earned a Review Reward.
      rewarded: isRewardedReview(review),
      rating: review.rating,
      title: review.title,
      content: review.content,
      createdAt: review.createdAt,
      // The merchant's own public reply (set via the admin's existing reply/edit/delete
      // actions in app.reviews.tsx) — display-safe as-is, no separate redaction needed the
      // way reviewerEmail/reviewerLocation above require.
      reply: review.reply,
      repliedAt: review.repliedAt,
      helpfulCount: review.helpfulCount,
      notHelpfulCount: review.notHelpfulCount,
      myVote: myVotes[review.id] ?? null,
      media: review.media.map(serializeMedia),
    })),
  });
};

const MIN_HUMAN_FILL_MS = 2000;

export function isAutomatedSubmission(honeypot: string, elapsedMs: FormDataEntryValue | null): boolean {
  if (honeypot) return true;
  if (elapsedMs === null || elapsedMs === "") return false;
  const elapsed = Number(elapsedMs);
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed < MIN_HUMAN_FILL_MS;
}

export const action = async ({ request }: ActionFunctionArgs) => {
  if (isPreflight(request)) {
    return preflightResponse();
  }

  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed." }, { status: 405 });
  }

  // Throws a 400 Response when the request wasn't genuinely forwarded by Shopify's App
  // Proxy (missing/invalid signature) — this is what actually rejects non-Shopify traffic.
  // `admin` is only present when a session exists for the shop (always true for an
  // installed, embedded app), and is what image uploads use to reach Shopify's Files API.
  const { admin } = await authenticate.public.appProxy(request);

  // `shop` comes from the verified, signed query param Shopify's proxy appends — not from
  // the request body, since the body itself isn't covered by the signature.
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop")?.trim() || "";

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ ok: false, error: "Invalid form submission." }, { status: 400 });
  }

  const field = (name: string) => String(formData.get(name) ?? "").trim();

  const productId = field("productId");
  const rating = Number(formData.get("rating"));
  const customerName = field("customerName");
  const customerEmail = field("customerEmail");
  const title = field("title");
  const content = field("content");
  const imageFiles = await readImageFilesFromFormData(formData, "images");
  const videoFiles = await readVideoFilesFromFormData(formData, "video");

  // Automated submissions. A person never sees or fills `website` (it is hidden from sight and
  // from assistive technology), and nobody writes a review in under two seconds. Either one is a
  // bot: answer exactly as a success would, so it learns nothing, and store nothing. Both are
  // sent by reviews-widget.js from version 114; an older script sends neither and is unaffected.
  if (isAutomatedSubmission(field("website"), formData.get("elapsedMs"))) {
    return json({ ok: true, review: { id: "", status: "PENDING", createdAt: new Date() }, media: null }, { status: 201 });
  }

  const errors: string[] = [];
  if (!shop) errors.push("Shop is required.");
  if (!productId) errors.push("Product ID is required.");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    errors.push("Rating must be a whole number between 1 and 5.");
  }
  if (!customerName) errors.push("Customer name is required.");
  if (!content) errors.push("Review content is required.");

  if (errors.length > 0) {
    return json({ ok: false, error: errors.join(" ") }, { status: 400 });
  }

  const store = await getStoreBySlug(storeSlugFromShop(shop));

  if (!store) {
    return json({ ok: false, error: "Shop not found." }, { status: 404 });
  }

  // Who may write a review here (Settings > Publishing & moderation). Enforced on the server:
  // the widget also hides or adjusts the form, but a hand-made POST must get the same answer.
  const policy = parseWebReviewPolicy(store.webReviewPolicy);
  if (policy === "off") {
    return json(
      { ok: false, error: "This store collects reviews from customers through review requests after an order." },
      { status: 403 },
    );
  }
  if (policy === "confirmed_buyers" && !customerEmail) {
    return json({ ok: false, error: "An email address is required, so we can confirm your review." }, { status: 400 });
  }

  const product = await getOrSyncProductForStoreByShopifyId(productId, store.id, admin);

  if (!product) {
    return json({ ok: false, error: "Product not found for this shop." }, { status: 404 });
  }

  const throttle = await checkAndRecordSubmission(store.id, request);
  if (!throttle.allowed) {
    return json(
      { ok: false, error: "Too many review submissions from this connection. Please try again later." },
      { status: 429 },
    );
  }

  try {
    const moderationSettings = await getModerationSettings(store.id);
    const decision = evaluateReview(moderationSettings, {
      rating,
      title: title || null,
      content,
      // Storefront widget submissions never carry a verified-purchase signal (contrast
      // r.$token.tsx, reached only via a merchant-issued, order-linked request link).
      verifiedPurchase: false,
    });

    // Under "confirmed buyers" nothing publishes until the author confirms an email that matches
    // an order; reviewVerification.server.ts runs the Moderation Rules again at that point.
    const awaitingConfirmation = policy === "confirmed_buyers";

    const review = await createReview(store.id, {
      productId: product.id,
      rating,
      title: title || null,
      content,
      reviewerName: customerName,
      reviewerEmail: customerEmail || null,
      autoApprove: awaitingConfirmation ? false : decision.autoApprove,
      moderationStatus: awaitingConfirmation ? AWAITING_CONFIRMATION : decision.moderationStatus,
      moderationReason: awaitingConfirmation
        ? "Waiting for the reviewer to confirm an email address that matches an order."
        : decision.moderationReason,
    });

    const confirmationRequested = shouldRequestConfirmation(policy, store.webReviewEmailConfirmation, customerEmail || null);
    if (confirmationRequested) {
      void sendReviewConfirmationEmail({
        storeId: store.id,
        storeName: store.name,
        reviewId: review.id,
        email: customerEmail,
        productName: product.name,
        policy,
      });
    }

    const heldNotificationSentTo =
      !awaitingConfirmation && decision.moderationStatus === "held" && moderationSettings.notifyOnHold && moderationSettings.notifyEmail
        ? moderationSettings.notifyEmail
        : null;

    if (heldNotificationSentTo) {
      void sendHeldReviewNotification({
        storeName: store.name,
        notifyEmail: heldNotificationSentTo,
        reviewerName: customerName,
        productName: product.name,
        rating,
        reason: decision.moderationReason ?? "Held by a Moderation Rule.",
      });
    }

    // Fires for every real customer submission, held or not — the merchant's own
    // new-review notification setting decides whether anything is actually sent (see
    // reviewNotifications.server.ts). Fire-and-forget for the same reason the held
    // notification above is: the review has already been created successfully, and a mail
    // failure must never turn that into an error for the shopper. `heldNotificationSentTo`
    // suppresses a duplicate when both notifications would land in the same inbox.
    void sendNewReviewNotification({
      storeId: store.id,
      reviewId: review.id,
      source: "storefront",
      heldNotificationSentTo,
    });

    // A review a Moderation Rule published immediately changes the product's rating in search
    // results; keep the structured data in step without waiting for an admin edit.
    if (decision.autoApprove && !awaitingConfirmation) {
      syncProductStructuredDataInBackground(store.domain, product.id);
    }

    let media: { uploaded: number; failed: Array<{ filename: string; error: string }> } | null = null;

    // Images and video upload independently (different permission, different provider call,
    // different validation) but are reported back as one combined summary — a customer
    // submitting both in the same review shouldn't see two separate success/failure messages
    // for what is, to them, one "add media" step.
    if (imageFiles.length > 0 || videoFiles.length > 0) {
      if (admin) {
        const [imageResult, videoResult] = await Promise.all([
          imageFiles.length > 0
            ? uploadReviewImages(review.id, imageFiles, admin)
            : Promise.resolve({ uploaded: [], failed: [] }),
          videoFiles.length > 0
            ? uploadReviewVideos(review.id, videoFiles, admin)
            : Promise.resolve({ uploaded: [], failed: [] }),
        ]);
        media = {
          uploaded: imageResult.uploaded.length + videoResult.uploaded.length,
          failed: [...imageResult.failed, ...videoResult.failed],
        };
      } else {
        media = {
          uploaded: 0,
          failed: [...imageFiles, ...videoFiles].map((file) => ({
            filename: file.filename,
            error: "Uploads are temporarily unavailable.",
          })),
        };
      }
    }

    return json(
      {
        ok: true,
        review: {
          id: review.id,
          status: review.status,
          createdAt: review.createdAt,
        },
        media,
        // What the widget tells the shopper after submitting.
        confirmation: { emailSent: confirmationRequested, required: awaitingConfirmation },
      },
      { status: 201 },
    );
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Unable to submit review." }, { status: 400 });
  }
};
