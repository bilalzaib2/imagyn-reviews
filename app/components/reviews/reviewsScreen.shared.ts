// Values the rebuilt Reviews screen and its detail panel both need.
//
// Kept out of the components so the two cannot drift, and out of the legacy route so deleting
// that route later removes nothing this depends on.
import { ReviewStatus } from "../../services/review.shared";

/** Must match the loader's own page size in app/routes/app.reviews.tsx. */
export const REVIEWS_PAGE_SIZE = 25;

/** How many media thumbnails the detail panel shows before collapsing the rest behind a chip. */
export const MEDIA_PREVIEW_COUNT = 4;

/**
 * The status filter bar.
 *
 * Archive is not a status — an archived review keeps whatever status it had — so it is a
 * separate axis, and selecting it clears any status filter. The two views are mutually
 * exclusive by construction.
 */
export const STATUS_FILTER_OPTIONS: Array<{ label: string; value: string; archive?: true }> = [
  { label: "All", value: "" },
  { label: "Pending", value: ReviewStatus.PENDING },
  { label: "Approved", value: ReviewStatus.APPROVED },
  { label: "Rejected", value: ReviewStatus.REJECTED },
  { label: "Archive", value: "", archive: true },
];

/** Status label, as a merchant reads it. Never the stored enum value. */
export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  [ReviewStatus.PENDING]: "Pending",
  [ReviewStatus.APPROVED]: "Approved",
  [ReviewStatus.REJECTED]: "Rejected",
};

/**
 * Status to Polaris badge tone.
 *
 * Rejected is `critical`, not a caution amber: rejecting a review is a terminal negative
 * outcome, and amber says "look at this" where red says "this one is out" — which is the state.
 * This mirrors the house badge's own mapping so the two look like one product while both exist.
 */
export const REVIEW_STATUS_TONE: Record<ReviewStatus, "success" | "warning" | "critical"> = {
  [ReviewStatus.PENDING]: "warning",
  [ReviewStatus.APPROVED]: "success",
  [ReviewStatus.REJECTED]: "critical",
};

export const formatCount = (value: number) => new Intl.NumberFormat("en").format(value);

export const formatShortDate = (value: Date | string) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(value));

export const formatLongDate = (value: Date | string) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
