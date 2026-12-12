// What a merchant can choose about the Product Reviews block (blocks/star_rating.liquid,
// reviews-widget.js), edited in Widgets → Product Reviews → Customize.
//
// STORAGE
//
// Flat keys on the store's "review-list" Widget row, next to the settings that row already held
// (showVerifiedBadge, showReviewerName, showDate, showLoadMoreButton, showWriteReviewButton,
// layout). No migration: a row saved before these existed reads the defaults below, and the
// defaults are exactly what the block rendered before they existed, so an untouched store looks
// the same.
//
// PRECEDENCE, highest first
//
//   1. A setting the merchant changed in the theme editor, for that one block. The block emits
//      an attribute only when a setting differs from its default, so a block placed and never
//      touched follows the app (THEME_EDITOR_SETTINGS lists which ones exist there).
//   2. The value saved here.
//   3. Brand Studio, for colours, type and corners (not stored here at all).
//   4. The default below.
//
// Pure data and functions: imported by the editor, the storefront endpoint and the tests.

export type ReviewsLayout = "list" | "grid" | "carousel";
export type ReviewsDensity = "comfortable" | "compact";
export type ReviewsSort = "recent" | "helpful" | "highest" | "lowest";
export type GalleryLayout = "strip" | "grid";
export type GalleryThumbSize = "small" | "medium" | "large";
export type GalleryAspect = "square" | "portrait" | "landscape";

export interface ProductReviewsSettings {
  // Layout
  layout: ReviewsLayout;
  density: ReviewsDensity;
  // Header
  /** null keeps the block's own heading ("Ratings & Reviews" unless changed in the theme editor). */
  heading: string | null;
  showAverageRating: boolean;
  showReviewCount: boolean;
  showHistogram: boolean;
  showRecommendation: boolean;
  showAiSummary: boolean;
  showWriteReviewButton: boolean;
  // Customer photos
  showGallery: boolean;
  galleryLayout: GalleryLayout;
  galleryThumbSize: GalleryThumbSize;
  galleryAspect: GalleryAspect;
  /** How many photos and videos show before "Show all". */
  galleryMaxItems: number;
  // Review cards
  showAvatar: boolean;
  showReviewerName: boolean;
  showDate: boolean;
  showTitle: boolean;
  showVerifiedBadge: boolean;
  showCardMedia: boolean;
  showHelpful: boolean;
  showReply: boolean;
  // Sorting and paging
  defaultSort: ReviewsSort;
  showFilters: boolean;
  reviewsPerPage: number;
  showLoadMoreButton: boolean;
}

export const DEFAULT_PRODUCT_REVIEWS_SETTINGS: ProductReviewsSettings = {
  layout: "list",
  density: "comfortable",
  heading: null,
  showAverageRating: true,
  showReviewCount: true,
  showHistogram: true,
  showRecommendation: true,
  showAiSummary: true,
  showWriteReviewButton: true,
  showGallery: true,
  galleryLayout: "strip",
  galleryThumbSize: "medium",
  galleryAspect: "square",
  galleryMaxItems: 12,
  showAvatar: false,
  showReviewerName: true,
  showDate: true,
  showTitle: true,
  showVerifiedBadge: true,
  showCardMedia: true,
  showHelpful: true,
  showReply: true,
  defaultSort: "recent",
  showFilters: true,
  reviewsPerPage: 10,
  showLoadMoreButton: true,
};

export const PRODUCT_REVIEWS_KEYS = Object.keys(DEFAULT_PRODUCT_REVIEWS_SETTINGS) as Array<keyof ProductReviewsSettings>;

export const HEADING_MAX_LENGTH = 80;

/** Grid and carousel layouts are Pro (permissions.canUseMultipleWidgetThemes). */
export const PRO_LAYOUTS: ReadonlyArray<ReviewsLayout> = ["grid", "carousel"];

/** Settings the block also has in the theme editor. A value changed there wins for that block. */
export const THEME_EDITOR_SETTINGS: ReadonlyArray<{ key: keyof ProductReviewsSettings; label: string }> = [
  { key: "heading", label: "Section heading" },
  { key: "showAverageRating", label: "Show average rating" },
  { key: "showReviewCount", label: "Show review count" },
  { key: "showWriteReviewButton", label: "Show write review button" },
  { key: "showAiSummary", label: "Show AI Summary" },
  { key: "reviewsPerPage", label: "Reviews per page" },
  { key: "layout", label: "Layout" },
  { key: "showLoadMoreButton", label: "Show Load More button" },
];

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function whole(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
}

function heading(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim().slice(0, HEADING_MAX_LENGTH);
  return trimmed || null;
}

/** Any stored or posted value, made safe: unknown keys dropped, out-of-range values clamped. */
export function normalizeProductReviewsSettings(raw: unknown): ProductReviewsSettings {
  const input = record(raw);
  const d = DEFAULT_PRODUCT_REVIEWS_SETTINGS;
  return {
    layout: pick(input.layout, ["list", "grid", "carousel"] as const, d.layout),
    density: pick(input.density, ["comfortable", "compact"] as const, d.density),
    heading: heading(input.heading),
    showAverageRating: flag(input.showAverageRating, d.showAverageRating),
    showReviewCount: flag(input.showReviewCount, d.showReviewCount),
    showHistogram: flag(input.showHistogram, d.showHistogram),
    showRecommendation: flag(input.showRecommendation, d.showRecommendation),
    showAiSummary: flag(input.showAiSummary, d.showAiSummary),
    showWriteReviewButton: flag(input.showWriteReviewButton, d.showWriteReviewButton),
    showGallery: flag(input.showGallery, d.showGallery),
    galleryLayout: pick(input.galleryLayout, ["strip", "grid"] as const, d.galleryLayout),
    galleryThumbSize: pick(input.galleryThumbSize, ["small", "medium", "large"] as const, d.galleryThumbSize),
    galleryAspect: pick(input.galleryAspect, ["square", "portrait", "landscape"] as const, d.galleryAspect),
    galleryMaxItems: whole(input.galleryMaxItems, 4, 24, d.galleryMaxItems),
    showAvatar: flag(input.showAvatar, d.showAvatar),
    showReviewerName: flag(input.showReviewerName, d.showReviewerName),
    showDate: flag(input.showDate, d.showDate),
    showTitle: flag(input.showTitle, d.showTitle),
    showVerifiedBadge: flag(input.showVerifiedBadge, d.showVerifiedBadge),
    showCardMedia: flag(input.showCardMedia, d.showCardMedia),
    showHelpful: flag(input.showHelpful, d.showHelpful),
    showReply: flag(input.showReply, d.showReply),
    defaultSort: pick(input.defaultSort, ["recent", "helpful", "highest", "lowest"] as const, d.defaultSort),
    showFilters: flag(input.showFilters, d.showFilters),
    reviewsPerPage: whole(input.reviewsPerPage, 1, 50, d.reviewsPerPage),
    showLoadMoreButton: flag(input.showLoadMoreButton, d.showLoadMoreButton),
  };
}

/** What the storefront is sent: the saved settings with the Pro layouts coerced for a Free store. */
export function storefrontProductReviewsSettings(raw: unknown, canUseAdvancedLayout: boolean): ProductReviewsSettings {
  const settings = normalizeProductReviewsSettings(raw);
  if (!canUseAdvancedLayout && PRO_LAYOUTS.includes(settings.layout)) settings.layout = "list";
  return settings;
}

/** The store's own reviews for the editor's preview (productReviewsPreview.server.ts), in the
 *  storefront endpoint's shape. */
export interface ProductReviewsPreviewData {
  productName: string;
  summary: { averageRating: number; totalReviews: number; ratingCounts?: Record<number, number> };
  reviews: Array<{
    id: string;
    reviewerName: string;
    verifiedPurchase: boolean;
    rating: number;
    title: string | null;
    content: string;
    createdAt: string;
    reply: string | null;
    repliedAt: string | null;
    helpfulCount: number;
    notHelpfulCount: number;
    myVote: null;
    media: Array<{ id: string; type: string; url: string; thumbnailUrl: string | null }>;
  }>;
  gallery: Array<{ id: string; reviewId: string; type: string; url: string; thumbnailUrl: string | null }>;
  aiSummary: { summary: string; recommendation: string | null } | null;
}
