import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { data, Form, isRouteErrorResponse, useActionData, useLoaderData, useNavigation, useRouteError } from "react-router";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";

import { isOrderBackedRequest, reviewRequestService } from "../services/review-request.server";
import { parseRatingParam, RATING_QUERY_PARAM } from "../services/email.shared";
import { suggestReviewTitle, SUGGESTED_TITLE_MAX_LENGTH } from "../services/review.shared";
import { createReview, issueRewardIfEligible } from "../services/review.server";
import { evaluateReview, getModerationSettings, sendHeldReviewNotification } from "../services/moderationRules.server";
import { sendNewReviewNotification } from "../services/reviewNotifications.server";
import {
  MAX_IMAGES_PER_REVIEW,
  MAX_VIDEO_DURATION_MS,
  MAX_VIDEO_SIZE_BYTES,
  readImageFilesFromFormData,
  readVideoFilesFromFormData,
  uploadReviewImages,
  uploadReviewVideos,
} from "../services/reviewMedia.server";
import { unauthenticated } from "../shopify.server";
import { syncProductStructuredDataInBackground } from "../services/structuredData/sync.server";
import { checkAndRecordSubmission } from "../services/reviewSubmissionThrottle.server";
import { appearanceService, getStorefrontAppearance } from "../services/appearance.server";
import { Button } from "../components/ui/Button";
import { StarRating } from "../components/reviews/StarRating";
import styles from "../styles/review-link.module.css";

type TokenErrorReason = "not_found" | "expired" | "used";

const ERROR_COPY: Record<TokenErrorReason, { title: string; message: string; icon: string }> = {
  not_found: {
    icon: "?",
    title: "Link not found",
    message: "This review link isn't valid. Double-check the URL, or ask for a new one.",
  },
  expired: {
    icon: "!",
    title: "This link has expired",
    message: "Review links stay open for a limited time. Reach out to the store for a new one.",
  },
  used: {
    icon: "✓",
    title: "Already submitted",
    message: "You've already reviewed this — thank you for sharing your feedback!",
  },
};

// Public, unauthenticated on purpose — no authenticate.admin() call. Reached only via the
// tokenized link in a review request email (see review-request.server.ts's buildReviewUrl),
// never linked to from the admin or storefront.
export const loader = async ({ params, request }: LoaderFunctionArgs) => {
  const token = params.token;

  if (!token) {
    throw data({ reason: "not_found" as TokenErrorReason }, { status: 404 });
  }

  const result = await reviewRequestService.validateRequestToken(token);

  if (!result.ok) {
    const status = result.reason === "not_found" ? 404 : 410;
    throw data({ reason: result.reason }, { status });
  }

  // Fire on every valid view, not just the first — markRequestClicked only moves
  // "sent" -> "clicked" and is a no-op once the request has moved past that, so this is safe
  // to call unconditionally rather than tracking "have we already recorded this" ourselves.
  await reviewRequestService.markRequestClicked(token);

  const storeId = result.request.store.id;
  const [appearance, activeAppearance] = await Promise.all([
    getStorefrontAppearance(storeId, "review_request_landing"),
    appearanceService.getActive(storeId),
  ]);

  // The rating the customer already tapped in the email's one-tap star row, if they used it.
  // Strictly parsed and silently ignored when absent or nonsense (see parseRatingParam) — this
  // is a public page reached from a link anyone can edit, so a bad value must degrade to "no
  // pre-selection", never to an error a customer cannot get past.
  //
  // Pre-selecting is the whole point and it is NOT review gating: every star in the email
  // links here, this page is identical whichever one was tapped, and the customer can change
  // the rating freely below before submitting. Nothing was recorded by the tap itself.
  const initialRating = parseRatingParam(new URL(request.url).searchParams.get(RATING_QUERY_PARAM));

  return {
    initialRating,
    productName: result.request.product?.name ?? "your recent purchase",
    productImage: result.request.product?.featuredImage ?? null,
    storeName: result.request.store.name,
    customerName: result.request.name ?? "",
    customMessage: result.request.customMessage,
    maxPhotos: MAX_IMAGES_PER_REVIEW,
    // Passed through the loader (not imported directly by the client component) for the same
    // reason maxPhotos already is — reviewMedia.server.ts is server-only, and referencing its
    // exports from client-rendered code breaks the build (React Router can't tree-shake a
    // server module out of the client bundle once client code depends on it too).
    maxVideoSizeBytes: MAX_VIDEO_SIZE_BYTES,
    maxVideoDurationSeconds: MAX_VIDEO_DURATION_MS / 1000,
    // Global Brand inheritance (Brand Studio) — same gate as reviews-site.$slug.tsx: only
    // apply real overrides once the merchant has actually saved a configuration, since this
    // page's own CSS defaults weren't co-designed to match AppearanceTokens' defaults.
    appearance,
    hasCustomBrand: activeAppearance !== null,
  };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const token = params.token;

  if (!token) {
    return data({ ok: false as const, error: "This review link isn't valid." }, { status: 404 });
  }

  // Re-validated here, not just in the loader — time passes between page load and submit,
  // and the token could expire or (via another tab) already be used in between.
  const result = await reviewRequestService.validateRequestToken(token);

  if (!result.ok) {
    const status = result.reason === "not_found" ? 404 : 410;
    return data({ ok: false as const, error: ERROR_COPY[result.reason].message }, { status });
  }

  if (!result.request.product) {
    return data(
      { ok: false as const, error: "This review link is no longer linked to a product." },
      { status: 410 },
    );
  }

  // Same IP-bucketed defense as api.reviews.tsx — this route is token-gated (bounded by how
  // many real requests a merchant has issued), so the realistic abuse case is narrower, but a
  // stolen/leaked link being replayed in a script is still worth the same cheap check.
  const throttle = await checkAndRecordSubmission(result.request.store.id, request);
  if (!throttle.allowed) {
    return data(
      { ok: false as const, error: "Too many review submissions from this connection. Please try again later." },
      { status: 429 },
    );
  }

  const formData = await request.formData();
  const rating = Number(formData.get("rating") || "0");
  const title = String(formData.get("title") || "").trim();
  const content = String(formData.get("content") || "").trim();
  const reviewerName = String(formData.get("reviewerName") || "").trim();
  const imageFiles = await readImageFilesFromFormData(formData, "photos");
  const videoFiles = await readVideoFilesFromFormData(formData, "video");

  let reviewId: string;
  let approvedReview: Awaited<ReturnType<typeof createReview>> | null = null;

  // Verified Buyer needs a real Shopify order behind the request. A request made from a CSV
  // row (or any other manual path) carries only an email the merchant typed, so a review
  // submitted from it is a genuine customer review but not a verified purchase.
  const verifiedPurchase = isOrderBackedRequest(result.request);

  try {
    const moderationSettings = await getModerationSettings(result.request.store.id);
    const decision = evaluateReview(moderationSettings, {
      rating,
      title: title || null,
      content,
      verifiedPurchase,
    });

    const review = await createReview(result.request.store.id, {
      productId: result.request.product.id,
      rating,
      title: title || null,
      content,
      reviewerName,
      reviewerEmail: result.request.email,
      verifiedPurchase,
      verification: verifiedPurchase ? { source: "order_backed", orderId: result.request.shopifyOrderId } : undefined,
      autoApprove: decision.autoApprove,
      moderationStatus: decision.moderationStatus,
      moderationReason: decision.moderationReason,
    });
    reviewId = review.id;
    if (decision.autoApprove) {
      approvedReview = review;
    }

    const heldNotificationSentTo =
      decision.moderationStatus === "held" && moderationSettings.notifyOnHold && moderationSettings.notifyEmail
        ? moderationSettings.notifyEmail
        : null;

    if (heldNotificationSentTo) {
      void sendHeldReviewNotification({
        storeName: result.request.store.name,
        notifyEmail: heldNotificationSentTo,
        reviewerName,
        productName: result.request.product.name ?? "your product",
        rating,
        reason: decision.moderationReason ?? "Held by a Moderation Rule.",
      });
    }

    // Same merchant new-review notification the storefront widget path sends (see
    // api.reviews.tsx) — a review submitted through a request link is no less a real new
    // review. Fire-and-forget; the review above has already been created successfully.
    void sendNewReviewNotification({
      storeId: result.request.store.id,
      reviewId: review.id,
      source: "review_request",
      heldNotificationSentTo,
    });
  } catch (error) {
    return data(
      { ok: false as const, error: error instanceof Error ? error.message : "Unable to submit review." },
      { status: 400 },
    );
  }

  // Photos and video are both best-effort: the review itself has already been created
  // successfully above, so a storage/Admin API hiccup here only downgrades to a warning,
  // never loses the review. This route has no live Shopify session (it's reached by a public
  // link, not an embedded request), so it uses shopify.server.ts's `unauthenticated.admin(shop)`
  // — the SDK's documented mechanism for Admin API access outside a request Shopify itself
  // originated — to reach the same uploadReviewImages/uploadReviewVideos path api.reviews.tsx's
  // storefront widget submissions use.
  let mediaWarning: string | null = null;
  let hasPhoto = false;
  let hasVideo = false;

  if (imageFiles.length > 0 || videoFiles.length > 0) {
    if (result.request.store.domain) {
      try {
        const { admin } = await unauthenticated.admin(result.request.store.domain);
        const [imageResult, videoResult] = await Promise.all([
          imageFiles.length > 0 ? uploadReviewImages(reviewId, imageFiles, admin) : Promise.resolve({ uploaded: [], failed: [] }),
          videoFiles.length > 0 ? uploadReviewVideos(reviewId, videoFiles, admin) : Promise.resolve({ uploaded: [], failed: [] }),
        ]);

        hasPhoto = imageResult.uploaded.length > 0;
        hasVideo = videoResult.uploaded.length > 0;

        const uploadedCount = imageResult.uploaded.length + videoResult.uploaded.length;
        const failedCount = imageResult.failed.length + videoResult.failed.length;

        if (failedCount > 0) {
          mediaWarning =
            uploadedCount > 0
              ? `${failedCount} file${failedCount === 1 ? "" : "s"} couldn't be uploaded.`
              : "Your review was submitted, but the media couldn't be uploaded.";
        }
      } catch (error) {
        console.error(`Failed to get admin session for media upload (store ${result.request.store.domain}):`, error);
        mediaWarning = "Your review was submitted, but the media couldn't be uploaded.";
      }
    } else {
      mediaWarning = "Your review was submitted, but the media couldn't be uploaded.";
    }
  }

  // Review Rewards evaluation — only for a review that was genuinely auto-approved right now
  // (never for one still pending/held moderation), and only after the media upload above so
  // a requirePhoto/requireVideo condition sees the real, just-uploaded attachment instead of
  // the review's state at creation time (before any media existed). Fire-and-forget: never
  // blocks or affects this response either way — see review.server.ts's issueRewardIfEligible.
  if (approvedReview) {
    // Published right now, so the product's search-result rating changes with it.
    syncProductStructuredDataInBackground(result.request.store.domain, approvedReview.productId);
    void issueRewardIfEligible(result.request.store.id, {
      id: approvedReview.id,
      status: approvedReview.status,
      rating: approvedReview.rating,
      verifiedPurchase: approvedReview.verifiedPurchase,
      reviewerName: approvedReview.reviewerName,
      reviewerEmail: approvedReview.reviewerEmail,
      product: approvedReview.product,
      hasPhoto,
      hasVideo,
    });
  }

  // Token is only consumed after the review is successfully created — a failed submission
  // (validation error, DB error) leaves the link usable for a retry. Photo upload outcome
  // never affects this, since the review itself is what the token guards against duplicating.
  await reviewRequestService.consumeRequestToken(result.request.id);

  return { ok: true as const, mediaWarning };
};

// Without this, React Router's default post-action revalidation re-runs the loader
// immediately after a successful submission — which re-validates the token this exact
// submission just consumed, gets "used" back, and throws the ErrorBoundary's "Already
// submitted" state instead of ever rendering the actionData.ok success screen below. This
// route's loader data (product/store info) never changes during a visit, so it never needs
// to revalidate after the one action this page has.
export function shouldRevalidate() {
  return false;
}

export default function ReviewLinkPage() {
  const {
    initialRating,
    productName,
    productImage,
    storeName,
    customerName,
    customMessage,
    maxPhotos,
    maxVideoSizeBytes,
    maxVideoDurationSeconds,
    appearance,
    hasCustomBrand,
  } = useLoaderData<typeof loader>();

  // Global Brand inheritance (Brand Studio) — see reviews-site.$slug.tsx's identical pattern
  // for why this is gated on hasCustomBrand.
  const brandStyle: CSSProperties = hasCustomBrand
    ? ({
        "--brand-accent": appearance.colors.starColor,
        "--brand-border": appearance.colors.borderColor,
        "--brand-surface": appearance.colors.surfaceColor,
        "--brand-radius": `${appearance.corners.radius}px`,
      } as CSSProperties)
    : {};
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  // Falls back to the five-star default this page has always opened on when the customer
  // arrived without tapping a star (a copy-pasted link, or the CTA button rather than the star
  // row). Not a judgement that five is the expected answer — it is the pre-existing behaviour,
  // and the star row is what makes the opening value genuinely theirs.
  const [rating, setRating] = useState(initialRating ?? 5);
  /** The headline. Controlled now (it was uncontrolled) so a suggestion can be offered as the
   *  customer writes — see onBodyChange below. */
  const [title, setTitle] = useState("");
  /** Whether the customer has typed in the headline field themselves. Once true, no suggestion
   *  is ever applied again: a headline they wrote must never be overwritten by one derived from
   *  their body text. */
  const [titleTouched, setTitleTouched] = useState(false);
  const [content, setContent] = useState("");
  /**
   * Offers a headline derived from the first sentence of the body, while the customer has not
   * written one themselves.
   *
   * Judge.me parity. A suggestion, not an imposition: it stops the moment they touch the
   * headline field, it is fully editable, and clearing the body clears an unedited suggestion
   * rather than leaving a stale one behind.
   */
  const onBodyChange = (next: string) => {
    setContent(next);
    if (titleTouched) return;
    setTitle(suggestReviewTitle(next) ?? "");
  };

  const [photos, setPhotos] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [video, setVideo] = useState<File | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Native file inputs expose an immutable FileList, so "add more" and "remove one" both work
  // by rebuilding the input's .files from our own File[] state via DataTransfer — the standard
  // technique for a removable multi-file picker (there's no other way to mutate a FileList).
  const syncFileInput = (files: File[]) => {
    if (!fileInputRef.current) return;
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    fileInputRef.current.files = transfer.files;
  };

  const handlePhotosSelected = (fileList: FileList | null) => {
    if (!fileList) return;
    const next = [...photos, ...Array.from(fileList)].slice(0, maxPhotos);
    setPhotos(next);
    syncFileInput(next);
  };

  const removePhoto = (index: number) => {
    const next = photos.filter((_, i) => i !== index);
    setPhotos(next);
    syncFileInput(next);
  };

  // Client-side only — a UX convenience that saves the customer an upload-then-rejection
  // round trip, never the actual security boundary. validateVideoFile in reviewMedia.server.ts
  // re-checks MIME/size/duration server-side regardless of what happens here.
  const readVideoDurationSeconds = (file: File): Promise<number | null> => {
    return new Promise((resolve) => {
      const el = document.createElement("video");
      el.preload = "metadata";
      const url = URL.createObjectURL(file);
      el.src = url;
      el.onloadedmetadata = () => {
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(el.duration) ? el.duration : null);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
    });
  };

  const handleVideoSelected = async (fileList: FileList | null) => {
    const file = fileList?.[0] ?? null;
    setVideoError(null);

    if (!file) {
      setVideo(null);
      return;
    }
    if (!["video/mp4", "video/quicktime"].includes(file.type)) {
      setVideoError("Use an MP4 or MOV video.");
      if (videoInputRef.current) videoInputRef.current.value = "";
      return;
    }
    if (file.size > maxVideoSizeBytes) {
      setVideoError("Video exceeds the 100MB limit.");
      if (videoInputRef.current) videoInputRef.current.value = "";
      return;
    }

    const durationSeconds = await readVideoDurationSeconds(file);
    if (durationSeconds !== null && durationSeconds > maxVideoDurationSeconds) {
      setVideoError("Video exceeds the 60 second limit.");
      if (videoInputRef.current) videoInputRef.current.value = "";
      return;
    }

    setVideo(file);
  };

  const removeVideo = () => {
    setVideo(null);
    setVideoError(null);
    if (videoInputRef.current) videoInputRef.current.value = "";
  };

  if (actionData?.ok) {
    return (
      <div className={styles.page} style={brandStyle}>
        <div className={styles.card}>
          <div className={styles.status}>
            <div className={styles.statusIcon} aria-hidden="true">
              ✓
            </div>
            <h1 className={styles.title}>Thank you</h1>
            <p className={styles.message}>Your review of {productName} has been submitted.</p>
            {actionData.mediaWarning ? <p className={styles.mediaWarning}>{actionData.mediaWarning}</p> : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page} style={brandStyle}>
      <div className={styles.card}>
        {productImage ? (
          <img src={productImage} alt={productName} className={styles.productImage} />
        ) : null}
        <p className={styles.eyebrow}>{storeName}</p>
        <h1 className={styles.title}>How was your {productName}?</h1>
        <p className={styles.message}>
          {customMessage || "Your feedback helps other shoppers decide with confidence — it only takes a minute."}
        </p>

        {actionData && !actionData.ok ? <div className={styles.error}>{actionData.error}</div> : null}

        <Form method="post" encType="multipart/form-data">
          <div className={styles.field}>
            <span className={styles.label}>Rating</span>
            <StarRating value={rating} onChange={setRating} size={28} />
            <input type="hidden" name="rating" value={rating} />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="title">
              Headline <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}>(optional)</span>
            </label>
            <input
              id="title"
              name="title"
              type="text"
              className={styles.input}
              maxLength={SUGGESTED_TITLE_MAX_LENGTH}
              value={title}
              onChange={(event) => {
                setTitleTouched(true);
                setTitle(event.target.value);
              }}
            />
            <p className={styles.hint}>We&apos;ll suggest one from your review — edit or clear it freely.</p>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="content">
              Your review
            </label>
            <textarea
              id="content"
              name="content"
              className={styles.textarea}
              value={content}
              onChange={(event) => onBodyChange(event.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="reviewerName">
              Your name
            </label>
            <input
              id="reviewerName"
              name="reviewerName"
              type="text"
              className={styles.input}
              defaultValue={customerName}
              required
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="photos">
              Photos <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}>(optional)</span>
            </label>
            <input
              ref={fileInputRef}
              id="photos"
              name="photos"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className={styles.photoInput}
              disabled={photos.length >= maxPhotos}
              onChange={(event) => handlePhotosSelected(event.target.files)}
            />
            <p className={styles.hint}>Up to {maxPhotos} photos, 5MB each.</p>

            {photos.length > 0 ? (
              <div className={styles.photoPreviewGrid}>
                {photos.map((file, index) => (
                  <div key={`${file.name}-${index}`} className={styles.photoThumb}>
                    <img src={URL.createObjectURL(file)} alt={file.name} />
                    <button
                      type="button"
                      className={styles.photoThumbRemove}
                      onClick={() => removePhoto(index)}
                      aria-label={`Remove ${file.name}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="video">
              Video <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}>(optional)</span>
            </label>
            <input
              ref={videoInputRef}
              id="video"
              name="video"
              type="file"
              accept="video/mp4,video/quicktime"
              className={styles.photoInput}
              disabled={Boolean(video)}
              onChange={(event) => handleVideoSelected(event.target.files)}
            />
            <p className={styles.hint}>One video, up to 100MB, 60 seconds. MP4 or MOV.</p>
            {videoError ? <p className={styles.error}>{videoError}</p> : null}

            {video ? (
              <div className={styles.photoPreviewGrid}>
                <div className={styles.photoThumb}>
                  <video src={URL.createObjectURL(video)} muted controls />
                  <button
                    type="button"
                    className={styles.photoThumbRemove}
                    onClick={removeVideo}
                    aria-label={`Remove ${video.name}`}
                  >
                    ×
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className={styles.actions}>
            <Button type="submit" variant="primary" fullWidth disabled={isSubmitting}>
              {isSubmitting ? "Submitting..." : "Submit review"}
            </Button>
          </div>
        </Form>
      </div>
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();

  if (isRouteErrorResponse(error)) {
    const reason: TokenErrorReason =
      error.data && typeof error.data === "object" && "reason" in error.data
        ? (error.data.reason as TokenErrorReason)
        : "not_found";
    const copy = ERROR_COPY[reason] ?? ERROR_COPY.not_found;

    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.status}>
            <div className={styles.statusIcon} aria-hidden="true">
              {copy.icon}
            </div>
            <h1 className={styles.title}>{copy.title}</h1>
            <p className={styles.message}>{copy.message}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.status}>
          <h1 className={styles.title}>Something went wrong</h1>
          <p className={styles.message}>Please try again in a moment.</p>
        </div>
      </div>
    </div>
  );
}
