// One review, in full, beside the queue it came from.
//
// A real second column on a wide screen and a drawer below that — see the stylesheet for why
// the drawer is fixed rather than sticky. Everything a merchant can do to a single review
// happens here: read it, see who left it and whether they bought it, look at their photos,
// reply (or have the AI draft one), moderate it, file it, edit it, delete it.
//
// Presentational. Every mutation is a callback the screen owns, because the screen is what
// holds the optimistic state those mutations update.
import { useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router";

import { StarRating } from "./StarRating";
import { VerifiedBadge } from "./VerifiedBadge";
import { verificationEvidenceLabel } from "../../services/reviewVerification.shared";
import { ImportedBadge } from "./ImportedBadge";
import { FeaturedBadge } from "./FeaturedBadge";
import { RewardBadge } from "./RewardBadge";
import { useOverlay } from "../ui/useOverlay";
import {
  MEDIA_PREVIEW_COUNT,
  REVIEW_STATUS_LABEL,
  REVIEW_STATUS_TONE,
  formatLongDate,
  formatShortDate,
} from "./reviewsScreen.shared";
import type { ProductAiSummaryRecord } from "../../services/aiSummary.server";
import type { ReviewWithProduct } from "../../services/review.server";
import {
  AI_REPLY_TONES,
  AI_REPLY_TONE_LABELS,
  DEFAULT_AI_REPLY_TONE,
  isAiReplyTone,
  type AiReplyTone,
} from "../../services/ai/replyTone.shared";
import { IMPORT_SOURCES } from "../../services/importers/types";
import { ReviewStatus, reviewHideReasonLabel } from "../../services/review.shared";
import styles from "../../styles/app.reviews.next.module.css";

/** The lightbox is one element reused for whichever media the merchant opened. */
const MEDIA_MODAL = "review-media-modal";

/** The voice "Draft with AI" writes in, wherever that button appears. */
function ReplyVoiceSelect({
  value,
  disabled,
  onChange,
}: {
  value: AiReplyTone;
  disabled: boolean;
  onChange: (tone: AiReplyTone) => void;
}) {
  return (
    <s-select
      label="AI voice"
      name="replyTone"
      value={value}
      details={AI_REPLY_TONE_LABELS[value].hint}
      {...(disabled ? { disabled: true } : {})}
      onChange={(event) => {
        const next = (event.target as HTMLSelectElement).value;
        onChange(isAiReplyTone(next) ? next : DEFAULT_AI_REPLY_TONE);
      }}
    >
      {AI_REPLY_TONES.map((tone) => (
        <s-option key={tone} value={tone}>
          {AI_REPLY_TONE_LABELS[tone].label}
        </s-option>
      ))}
    </s-select>
  );
}

export interface ReviewDetailPanelProps {
  review: ReviewWithProduct & { status: ReviewStatus };
  aiSummary?: ProductAiSummaryRecord;
  /** Ids of media rows already deleted in this session, hidden before the server confirms. */
  deletedMediaIds: Record<string, true>;
  isMutating: boolean;
  isReplySaving: boolean;
  isDraftingReply: boolean;
  /** Opened by the `reply=1` deep link from the new-review notification email. */
  openReplyEditor: boolean;
  editHref: string;
  onClose: () => void;
  onApprove: () => void;
  onReject: () => void;
  onToggleArchive: () => void;
  onToggleFeatured: () => void;
  onDelete: () => void;
  onSaveReply: (reply: string) => void;
  onDeleteReply: () => void;
  onDraftReply: (existingDraft: string, tone: AiReplyTone) => void;
  onDeleteMedia: (mediaId: string) => void;
  /** The draft the screen is holding, so an AI draft can land in it from outside. */
  replyDraft: string;
  onReplyDraftChange: (value: string) => void;
}

export function ReviewDetailPanel({
  review,
  aiSummary,
  deletedMediaIds,
  isMutating,
  isReplySaving,
  isDraftingReply,
  openReplyEditor,
  editHref,
  onClose,
  onApprove,
  onReject,
  onToggleArchive,
  onToggleFeatured,
  onDelete,
  onSaveReply,
  onDeleteReply,
  onDraftReply,
  onDeleteMedia,
  replyDraft,
  onReplyDraftChange,
}: ReviewDetailPanelProps) {
  const [isReplyEditing, setIsReplyEditing] = useState(openReplyEditor);
  const [showAllMedia, setShowAllMedia] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<ReviewWithProduct["media"][number] | null>(null);
  /** The voice "Draft with AI" writes in. Deliberately not persisted: a complaint and a rave
   *  rarely want the same register, and a saved default would quietly apply a voice the
   *  merchant picked once for one awkward review. */
  const [replyTone, setReplyTone] = useState<AiReplyTone>(DEFAULT_AI_REPLY_TONE);

  const lightbox = useOverlay(MEDIA_MODAL);
  const replyEditorRef = useRef<HTMLDivElement | null>(null);

  // Collapse the editor and the photo strip whenever a different review is shown. The panel is
  // keyed on review id by the screen, so this only runs when the content genuinely changes.
  useEffect(() => {
    setIsReplyEditing(openReplyEditor);
    setShowAllMedia(false);
  }, [review.id, openReplyEditor]);

  // A published reply closes the editor. Found in the real admin: after "Reply published." the
  // editor stayed open with Publish still live, so it read as unsaved. Keyed on the stored reply
  // changing to what was written — not on the request finishing — so a failed publish, or an AI
  // draft (which never touches the stored reply), leaves the merchant's text where it was.
  useEffect(() => {
    if (review.reply && review.reply.trim() === replyDraft.trim()) setIsReplyEditing(false);
    // replyDraft is read, not watched: typing must never close the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review.reply]);

  // An AI draft arriving from outside opens the editor it is meant to land in.
  useEffect(() => {
    if (isDraftingReply) setIsReplyEditing(true);
  }, [isDraftingReply]);

  // Brings the whole editor — including Publish, which sits at its foot — above the pinned
  // moderation bar. Without this the actions open half under that bar and look broken until
  // the merchant thinks to scroll.
  useEffect(() => {
    if (!isReplyEditing) return;
    // Instant, not smooth: the actions have to be clear of the moderation bar by the time the
    // merchant looks, and a smooth scroll leaves them under it for the length of the animation.
    replyEditorRef.current?.scrollIntoView({ block: "end", behavior: "auto" });
  }, [isReplyEditing]);

  const visibleMedia = review.media.filter((item) => !deletedMediaIds[item.id]);
  const shownMedia = showAllMedia ? visibleMedia : visibleMedia.slice(0, MEDIA_PREVIEW_COUNT);
  const hiddenMediaCount = visibleMedia.length - shownMedia.length;

  const productName = review.productTitle ?? review.product?.name ?? "Unassigned product";
  const importSourceLabel =
    IMPORT_SOURCES.find((source) => source.value === review.importSource)?.label ?? review.importSource;

  const openLightbox = (item: ReviewWithProduct["media"][number]) => {
    setLightboxMedia(item);
    lightbox.show();
  };

  return (
    <>
      <aside className={styles.detailPanel} aria-label="Review details">
        <div className={styles.detailTop}>
          <s-button variant="tertiary" icon="x" onClick={onClose}>
            Close
          </s-button>
        </div>

        <div className={styles.detailHeader}>
          <div className={styles.badgeRow}>
            <s-badge tone={REVIEW_STATUS_TONE[review.status]}>{REVIEW_STATUS_LABEL[review.status]}</s-badge>
            {review.moderationStatus === "auto_approved" ? <s-badge>Auto approved</s-badge> : null}
            {review.verifiedPurchase ? <VerifiedBadge /> : null}
            {review.externalId ? <ImportedBadge /> : null}
            {review.featured ? <FeaturedBadge /> : null}
            <RewardBadge reward={review.reward} />
          </div>

          <h2 className={review.title ? styles.detailTitle : `${styles.detailTitle} ${styles.detailTitleEmpty}`}>
            {review.title ?? "No title provided"}
          </h2>

          <div className={styles.detailRating}>
            <StarRating value={review.rating} size={15} tone="rating" />
            <span className={styles.detailRatingValue}>{review.rating.toFixed(1)}</span>
          </div>
        </div>

        {/* The decision row sits directly under the title, not at the bottom of the panel. At
            the bottom, on any admin window under ~1,000px tall, Approve / Reject / Archive were
            below the fold — found in the real admin on Verve Online — and reachable only by
            scrolling the whole page. Here they are in view the moment a review opens, which is
            also where Shopify places a record's primary actions. */}
        <div className={styles.detailFooter}>
          {/* Status-aware: a review already in a state does not get an active action for that
              same state again. The opposite action always remains, because the services are
              plain status setters with no state machine — this is UI truthfulness, not a new
              backend rule. */}
          {review.status !== ReviewStatus.APPROVED ? (
            <s-button variant="primary" {...(isMutating ? { disabled: true } : {})} onClick={onApprove}>
              Approve
            </s-button>
          ) : null}
          {review.status !== ReviewStatus.REJECTED ? (
            <s-button variant="secondary" {...(isMutating ? { disabled: true } : {})} onClick={onReject}>
              Reject
            </s-button>
          ) : null}
          <s-button variant="secondary" {...(isMutating ? { disabled: true } : {})} onClick={onToggleArchive}>
            {review.archivedAt ? "Restore" : "Archive"}
          </s-button>

          {/* Curation, not moderation: it decides which reviews lead the storefront carousel.
              Sits beside Archive for that reason rather than among the verdict buttons. */}
          <s-button variant="secondary" {...(isMutating ? { disabled: true } : {})} onClick={onToggleFeatured}>
            {review.featured ? "Unfeature" : "Feature"}
          </s-button>

          {/* Edit and Delete are direct controls rather than a menu — see ReviewsScreen for
              why s-menu cannot be trusted with an action a merchant needs. The footer wraps on
              a narrow panel, which is a better outcome than a hidden action. */}
          <s-button variant="secondary" href={editHref}>
            Edit review
          </s-button>
          <s-button
            variant="tertiary"
            tone="critical"
            {...(isMutating ? { disabled: true } : {})}
            onClick={onDelete}
          >
            Delete review
          </s-button>
        </div>
        <div className={styles.detailBody}>
          <p className={styles.reviewText}>{review.content}</p>

          {/* An app-owned box, not s-box + s-stack. Both hosts lay out as display: contents in
              the Polaris build this app loads, so inside .detailBody's grid the background kept
              the height of the heading alone and the summary text overflowed it — painted
              straight over the Customer / Product rows below. Found in the real admin on Verve
              Online; the harness fixture had no summary, so it never drew this block. */}
          {aiSummary ? (
            <section className={styles.summaryBox} aria-label="What customers say about this product">
              <p className={styles.summaryTitle}>What customers say about this product</p>
              <p className={styles.summaryText}>{aiSummary.summary}</p>
              {aiSummary.recommendation ? <p className={styles.summaryText}>{aiSummary.recommendation}</p> : null}
              <RouterLink className={styles.inlineLink} to={`/app/products/${review.productId}`}>
                View full analysis
              </RouterLink>
            </section>
          ) : null}

          {/* Labelled facts in columns, which is how a merchant scans a record rather than
              reads it. Sentence-case labels at secondary weight, never uppercase micro-type. */}
          <dl className={styles.metaGrid}>
            <div className={styles.metaRow}>
              <dt className={styles.metaLabel}>Customer</dt>
              <dd className={styles.metaValue}>{review.reviewerName}</dd>
            </div>
            {review.reviewerEmail ? (
              <div className={styles.metaRow}>
                <dt className={styles.metaLabel}>Email</dt>
                <dd className={styles.metaValue}>{review.reviewerEmail}</dd>
              </div>
            ) : null}
            {review.reviewerLocation ? (
              <div className={styles.metaRow}>
                <dt className={styles.metaLabel}>Location</dt>
                <dd className={styles.metaValue}>{review.reviewerLocation}</dd>
              </div>
            ) : null}
            <div className={styles.metaRow}>
              <dt className={styles.metaLabel}>Product</dt>
              <dd className={styles.metaValue}>
                {/* The product this review is about, as a link. A merchant deciding on a
                    review often needs the product's other reviews and its rating to decide. */}
                {review.productId ? (
                  <RouterLink className={styles.inlineLink} to={`/app/products/${review.productId}`}>
                    {productName}
                  </RouterLink>
                ) : (
                  productName
                )}
              </dd>
            </div>
            <div className={styles.metaRow}>
              <dt className={styles.metaLabel}>Received</dt>
              <dd className={styles.metaValue}>{formatLongDate(review.createdAt)}</dd>
            </div>
            {review.moderationReason ? (
              <div className={styles.metaRow}>
                <dt className={styles.metaLabel}>Moderation</dt>
                <dd className={styles.metaValue}>{review.moderationReason}</dd>
              </div>
            ) : null}
            {/* Why a person hid it — a different fact from the Moderation row above, which
                records how the automated rules first classified it. */}
            {review.hiddenReason ? (
              <div className={styles.metaRow}>
                <dt className={styles.metaLabel}>Hidden</dt>
                <dd className={styles.metaValue}>
                  {reviewHideReasonLabel(review.hiddenReason) ?? review.hiddenReason}
                  {review.hiddenAt ? ` · ${formatShortDate(review.hiddenAt)}` : ""}
                </dd>
              </div>
            ) : null}
            {/* The evidence behind Verified Buyer (Review.verificationSource), so a merchant can
                see why a review carries the mark. A verified review with no source predates
                evidence being recorded and is labelled as such rather than guessed at. */}
            {review.verifiedPurchase ? (
              <div className={styles.metaRow}>
                <dt className={styles.metaLabel}>Verified</dt>
                <dd className={styles.metaValue}>{verificationEvidenceLabel(review.verificationSource)}</dd>
              </div>
            ) : review.emailConfirmedAt ? (
              <div className={styles.metaRow}>
                <dt className={styles.metaLabel}>Email</dt>
                <dd className={styles.metaValue}>Confirmed, but no matching order was found</dd>
              </div>
            ) : null}
            {review.importSource ? (
              <div className={styles.metaRow}>
                <dt className={styles.metaLabel}>Source</dt>
                <dd className={styles.metaValue}>
                  {importSourceLabel}
                  {review.sourceVerified === null
                    ? " · verification not claimed by source"
                    : review.sourceVerified
                      ? " · source claimed verified purchase (not Imagyn-verified)"
                      : " · source did not claim a verified purchase"}
                </dd>
              </div>
            ) : null}
            <div className={styles.metaRow}>
              <dt className={styles.metaLabel}>Helpful</dt>
              <dd className={styles.metaValue}>
                {review.helpfulCount} helpful · {review.notHelpfulCount} not helpful
              </dd>
            </div>
          </dl>

          {visibleMedia.length > 0 ? (
            <section className={styles.detailSection} aria-labelledby="review-media-heading">
              <h3 id="review-media-heading" className={styles.detailSectionTitle}>
                Photos and video
              </h3>
              <ul className={styles.mediaStrip}>
                {shownMedia.map((item) => (
                  <li key={item.id} className={styles.mediaThumb}>
                    {/* Opens in a lightbox rather than a new tab: a merchant checking whether a
                        photo is of the product should not lose the queue to do it. */}
                    <button
                      type="button"
                      className={styles.mediaThumbButton}
                      onClick={() => openLightbox(item)}
                      aria-label={item.type === "VIDEO" ? "Play video" : "View photo full size"}
                    >
                      {item.type === "VIDEO" ? (
                        <>
                          <video className={styles.mediaThumbMedia} src={item.url} muted preload="metadata" />
                          <span className={styles.mediaPlay} aria-hidden="true">
                            <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
                              <path d="M5 3.5l8 4.5-8 4.5z" />
                            </svg>
                          </span>
                        </>
                      ) : (
                        <img
                          className={styles.mediaThumbMedia}
                          src={item.thumbnailUrl ?? item.url}
                          alt={`Attachment from ${review.reviewerName}`}
                          loading="lazy"
                        />
                      )}
                    </button>
                    {/* Wrapped, because a Polaris button cannot be positioned directly: it
                        renders into a shadow root and the host does not take layout CSS. */}
                    <span className={styles.mediaDelete}>
                      <s-button
                        variant="primary"
                        tone="critical"
                        icon="delete"
                        accessibilityLabel={item.type === "VIDEO" ? "Delete video" : "Delete photo"}
                        {...(isMutating ? { disabled: true } : {})}
                        onClick={() => onDeleteMedia(item.id)}
                      />
                    </span>
                  </li>
                ))}
                {hiddenMediaCount > 0 ? (
                  <li>
                    <s-button variant="secondary" onClick={() => setShowAllMedia(true)}>
                      {`+${hiddenMediaCount} more`}
                    </s-button>
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          <section className={styles.detailSection} aria-labelledby="review-reply-heading">
            <h3 id="review-reply-heading" className={styles.detailSectionTitle}>
              Your reply
            </h3>

            {review.reply && !isReplyEditing ? (
              <>
                <blockquote className={styles.replyQuote}>{review.reply}</blockquote>
                <p className={styles.replyMeta}>
                  {review.repliedAt ? `Last updated ${formatLongDate(review.repliedAt)}` : "Published"}
                </p>
                <div className={styles.actionRow}>
                  <s-button
                    variant="secondary"
                    {...(isReplySaving ? { disabled: true } : {})}
                    onClick={() => setIsReplyEditing(true)}
                  >
                    Edit reply
                  </s-button>
                  <s-button
                    variant="tertiary"
                    tone="critical"
                    {...(isReplySaving ? { disabled: true } : {})}
                    onClick={onDeleteReply}
                  >
                    Delete reply
                  </s-button>
                </div>
              </>
            ) : !isReplyEditing ? (
              <>
                <p className={styles.detailPlaceholder}>Not replied to yet.</p>
                <div className={styles.actionRow}>
                  <s-button variant="secondary" onClick={() => setIsReplyEditing(true)}>
                    Write a reply
                  </s-button>
                  <s-button
                    variant="tertiary"
                    {...(isDraftingReply ? { loading: true } : {})}
                    onClick={() => onDraftReply("", replyTone)}
                  >
                    Draft with AI
                  </s-button>
                </div>
                {/* The voice belongs beside the button that uses it, in both states. Having it
                    only inside the editor meant drafting from here silently used the default. */}
                <div className={styles.voiceField}>
                  <ReplyVoiceSelect
                    value={replyTone}
                    disabled={isDraftingReply}
                    onChange={setReplyTone}
                  />
                </div>
              </>
            ) : (
              <div className={styles.replyEditor} ref={replyEditorRef}>
                <s-text-area
                  label="Your reply"
                  labelAccessibilityVisibility="exclusive"
                  name="reply"
                  rows={4}
                  value={replyDraft}
                  placeholder="Write a public reply to this review"
                  {...(isReplySaving || isDraftingReply ? { disabled: true } : {})}
                  onInput={(event) => onReplyDraftChange((event.target as HTMLTextAreaElement).value)}
                />

                <ReplyVoiceSelect
                  value={replyTone}
                  disabled={isReplySaving || isDraftingReply}
                  onChange={setReplyTone}
                />

                <div className={styles.actionRow}>
                  <s-button
                    variant="primary"
                    {...(isReplySaving ? { loading: true } : {})}
                    {...(isReplySaving || isDraftingReply || replyDraft.trim().length === 0 ? { disabled: true } : {})}
                    onClick={() => onSaveReply(replyDraft)}
                  >
                    Publish reply
                  </s-button>
                  {/* Always a suggestion the merchant reviews before Publish ever fires — see
                      aiReplyDraft.server.ts on why this never auto-publishes. */}
                  <s-button
                    variant="secondary"
                    {...(isDraftingReply ? { loading: true } : {})}
                    {...(isReplySaving ? { disabled: true } : {})}
                    onClick={() => onDraftReply(replyDraft, replyTone)}
                  >
                    {replyDraft.trim() ? "Improve with AI" : "Draft with AI"}
                  </s-button>
                  <s-button
                    variant="tertiary"
                    {...(isReplySaving || isDraftingReply ? { disabled: true } : {})}
                    onClick={() => {
                      onReplyDraftChange(review.reply ?? "");
                      setIsReplyEditing(false);
                    }}
                  >
                    Cancel
                  </s-button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Moderation stays pinned to the bottom of the panel, so the verdict is reachable
            without scrolling back from a long review. */}
      </aside>

      <s-modal
        id={MEDIA_MODAL}
        heading={lightboxMedia?.type === "VIDEO" ? "Customer video" : "Customer photo"}
        size="large"
        padding="none"
        onHide={() => setLightboxMedia(null)}
      >
        {lightboxMedia ? (
          <div className={styles.lightbox}>
            {lightboxMedia.type === "VIDEO" ? (
              /* eslint-disable-next-line jsx-a11y/media-has-caption -- customer-recorded media: the app has no transcript and inventing one would be worse than having none. */
              <video className={styles.lightboxMedia} src={lightboxMedia.url} controls autoPlay />
            ) : (
              <img
                className={styles.lightboxMedia}
                src={lightboxMedia.url}
                alt={`Attachment from ${review.reviewerName}, full size`}
              />
            )}
          </div>
        ) : null}

        <div className={styles.modalActions}>
          <s-button onClick={() => lightbox.hide()}>Close</s-button>
        </div>
      </s-modal>
    </>
  );
}
