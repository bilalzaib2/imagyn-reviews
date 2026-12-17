// In-app customization for the storefront widgets that had little or none: Trust Badge, Product
// Rating Badge, Collection Rating Badges and the two AI summary blocks.
//
// Shape and precedence follow the Review Carousel (carouselSettings.shared.ts):
//
//  - Stored on one store-wide widget row (`type: "storefront-widgets"`), so no migration. A store
//    that never saved anything reads the defaults, and the defaults are exactly what each block
//    rendered before this module existed — an untouched live store looks the same.
//  - The app is the base. A Theme Editor value still wins, but only when the merchant changed it
//    from the block's default: each block emits a setting's attribute only in that case (see the
//    blocks' Liquid), so a block placed and never touched follows the app.
//
// Pure data and functions: imported by the admin editor, the storefront endpoints and the tests.

export type TrustBadgeDesign = "pill" | "seal";
export type TrustBadgeStyle = "outline" | "filled";
export type BadgeSize = "compact" | "standard" | "large";
export type StarStyle = "filled" | "outline";
export type Alignment = "left" | "center" | "right";
export type CollectionAlignment = "auto" | Alignment;
export type SummaryAlignment = "left" | "center";

export interface TrustBadgeCustomization {
  /** "seal" is the Verified Store seal. It renders only for a store that is certified right now
   *  and has the certification indicator on; otherwise the badge falls back to the pill. */
  design: TrustBadgeDesign;
  style: TrustBadgeStyle;
  size: BadgeSize;
  starStyle: StarStyle;
  /** Hex, or null for the Brand Studio star colour. */
  starColor: string | null;
  /** Hex, or null for black. */
  sealColor: string | null;
  showCertification: boolean;
  alignment: Alignment;
}

export interface RatingBadgeCustomization {
  size: BadgeSize;
  alignment: Alignment;
  showCount: boolean;
  showWriteButton: boolean;
}

export interface CollectionBadgeCustomization {
  /** "auto" follows the product card's own text alignment. */
  alignment: CollectionAlignment;
  size: BadgeSize;
  showCount: boolean;
}

export interface AiSummaryCustomization {
  showHeading: boolean;
  alignment: SummaryAlignment;
  /** The stored "Loved" and "Could improve" lists. Off by default: the blocks showed one
   *  paragraph before, and a merchant opts in to the longer layout. */
  showInsights: boolean;
}

export interface StoreReviewsCustomization {
  size: BadgeSize;
  /** px, 480–1200. */
  maxWidth: number;
  showRating: boolean;
  showDistribution: boolean;
  showCta: boolean;
  showAiSummary: boolean;
}

export interface FloatingReviewsCustomization {
  position: "right" | "left";
  /** % from the top on desktop, 10–90. */
  verticalPosition: number;
  showRating: boolean;
  showCount: boolean;
  showDistribution: boolean;
  showVerified: boolean;
  showMedia: boolean;
  closeOnOverlay: boolean;
}

export interface VideoCarouselCustomization {
  colorScheme: "inherit" | "light" | "dark";
  playButtonStyle: "solid" | "outline" | "minimal";
  showRating: boolean;
  showName: boolean;
  showVerified: boolean;
  showText: boolean;
  /** Characters, 60–240. */
  textLength: number;
  showProduct: boolean;
  showProductImage: boolean;
  showArrows: boolean;
  showDots: boolean;
}

/** Storefront Questions & Answers, a tab in the Product Reviews block. Off until the merchant
 *  turns it on in the app (Reviews → Questions), so no live storefront changes by itself. */
export interface ProductQuestionsCustomization {
  enabled: boolean;
}

/** "Powered by Imagyn Reviews" under the storefront widgets. "default" follows the store's
 *  install date (storefrontBranding.server.ts); "hide" needs a plan that can remove Imagyn's
 *  branding. Set from Brand Studio, not from the widget editor that posts the rest of this. */
export interface BrandingCustomization {
  poweredBy: "default" | "show" | "hide";
}

export interface StorefrontWidgetCustomization {
  productQuestions: ProductQuestionsCustomization;
  branding: BrandingCustomization;
  trustBadge: TrustBadgeCustomization;
  ratingBadge: RatingBadgeCustomization;
  collectionBadge: CollectionBadgeCustomization;
  productAiSummary: AiSummaryCustomization;
  storeAiSummary: AiSummaryCustomization;
  storeReviews: StoreReviewsCustomization;
  floatingReviews: FloatingReviewsCustomization;
  videoCarousel: VideoCarouselCustomization;
}

export const STOREFRONT_WIDGETS_TYPE = "storefront-widgets" as const;

export const DEFAULT_STOREFRONT_WIDGETS: StorefrontWidgetCustomization = {
  productQuestions: { enabled: false },
  branding: { poweredBy: "default" },
  trustBadge: {
    design: "pill",
    style: "outline",
    size: "standard",
    starStyle: "filled",
    starColor: null,
    sealColor: null,
    showCertification: true,
    alignment: "left",
  },
  ratingBadge: { size: "standard", alignment: "left", showCount: true, showWriteButton: true },
  // "center" was the only behaviour before; "auto" is offered, not imposed.
  collectionBadge: { alignment: "center", size: "standard", showCount: true },
  productAiSummary: { showHeading: true, alignment: "center", showInsights: false },
  storeAiSummary: { showHeading: true, alignment: "center", showInsights: false },
  // The three below equal each block's own Theme Editor defaults, so an untouched block
  // renders exactly as before.
  storeReviews: { size: "standard", maxWidth: 1080, showRating: true, showDistribution: true, showCta: true, showAiSummary: true },
  floatingReviews: {
    position: "right",
    verticalPosition: 50,
    showRating: true,
    showCount: true,
    showDistribution: true,
    showVerified: true,
    showMedia: true,
    closeOnOverlay: true,
  },
  videoCarousel: {
    colorScheme: "inherit",
    playButtonStyle: "solid",
    showRating: true,
    showName: true,
    showVerified: true,
    showText: true,
    textLength: 120,
    showProduct: true,
    showProductImage: true,
    showArrows: true,
    showDots: true,
  },
};

const HEX = /^#[0-9a-f]{6}$/i;

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function color(value: unknown): string | null {
  return typeof value === "string" && HEX.test(value.trim()) ? value.trim().toLowerCase() : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const SIZES = ["compact", "standard", "large"] as const;
const ALIGNMENTS = ["left", "center", "right"] as const;

function bounded(value: unknown, min: number, max: number, fallback: number, step = 1): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number / step) * step));
}

function normalizeSummary(raw: unknown, defaults: AiSummaryCustomization): AiSummaryCustomization {
  const input = record(raw);
  return {
    showHeading: flag(input.showHeading, defaults.showHeading),
    alignment: pick(input.alignment, ["left", "center"] as const, defaults.alignment),
    showInsights: flag(input.showInsights, defaults.showInsights),
  };
}

/**
 * Always returns a complete, safe customization: unknown keys dropped, every enum clamped,
 * colours accepted only as #rrggbb. Used on save (the form is not trusted) and on read (a row
 * saved before a field existed, or edited by hand, still renders).
 */
export function normalizeStorefrontWidgets(raw: unknown): StorefrontWidgetCustomization {
  const input = record(raw);
  const d = DEFAULT_STOREFRONT_WIDGETS;
  const trust = record(input.trustBadge);
  const rating = record(input.ratingBadge);
  const collection = record(input.collectionBadge);
  const store = record(input.storeReviews);
  const floating = record(input.floatingReviews);
  const video = record(input.videoCarousel);

  return {
    productQuestions: { enabled: flag(record(input.productQuestions).enabled, d.productQuestions.enabled) },
    branding: { poweredBy: pick(record(input.branding).poweredBy, ["default", "show", "hide"] as const, d.branding.poweredBy) },
    trustBadge: {
      design: pick(trust.design, ["pill", "seal"] as const, d.trustBadge.design),
      style: pick(trust.style, ["outline", "filled"] as const, d.trustBadge.style),
      size: pick(trust.size, SIZES, d.trustBadge.size),
      starStyle: pick(trust.starStyle, ["filled", "outline"] as const, d.trustBadge.starStyle),
      starColor: color(trust.starColor),
      sealColor: color(trust.sealColor),
      showCertification: flag(trust.showCertification, d.trustBadge.showCertification),
      alignment: pick(trust.alignment, ALIGNMENTS, d.trustBadge.alignment),
    },
    ratingBadge: {
      size: pick(rating.size, SIZES, d.ratingBadge.size),
      alignment: pick(rating.alignment, ALIGNMENTS, d.ratingBadge.alignment),
      showCount: flag(rating.showCount, d.ratingBadge.showCount),
      showWriteButton: flag(rating.showWriteButton, d.ratingBadge.showWriteButton),
    },
    collectionBadge: {
      alignment: pick(collection.alignment, ["auto", "left", "center", "right"] as const, d.collectionBadge.alignment),
      size: pick(collection.size, SIZES, d.collectionBadge.size),
      showCount: flag(collection.showCount, d.collectionBadge.showCount),
    },
    productAiSummary: normalizeSummary(input.productAiSummary, d.productAiSummary),
    storeAiSummary: normalizeSummary(input.storeAiSummary, d.storeAiSummary),
    storeReviews: {
      size: pick(store.size, SIZES, d.storeReviews.size),
      maxWidth: bounded(store.maxWidth, 480, 1200, d.storeReviews.maxWidth, 20),
      showRating: flag(store.showRating, d.storeReviews.showRating),
      showDistribution: flag(store.showDistribution, d.storeReviews.showDistribution),
      showCta: flag(store.showCta, d.storeReviews.showCta),
      showAiSummary: flag(store.showAiSummary, d.storeReviews.showAiSummary),
    },
    floatingReviews: {
      position: pick(floating.position, ["right", "left"] as const, d.floatingReviews.position),
      verticalPosition: bounded(floating.verticalPosition, 10, 90, d.floatingReviews.verticalPosition, 5),
      showRating: flag(floating.showRating, d.floatingReviews.showRating),
      showCount: flag(floating.showCount, d.floatingReviews.showCount),
      showDistribution: flag(floating.showDistribution, d.floatingReviews.showDistribution),
      showVerified: flag(floating.showVerified, d.floatingReviews.showVerified),
      showMedia: flag(floating.showMedia, d.floatingReviews.showMedia),
      closeOnOverlay: flag(floating.closeOnOverlay, d.floatingReviews.closeOnOverlay),
    },
    videoCarousel: {
      colorScheme: pick(video.colorScheme, ["inherit", "light", "dark"] as const, d.videoCarousel.colorScheme),
      playButtonStyle: pick(video.playButtonStyle, ["solid", "outline", "minimal"] as const, d.videoCarousel.playButtonStyle),
      showRating: flag(video.showRating, d.videoCarousel.showRating),
      showName: flag(video.showName, d.videoCarousel.showName),
      showVerified: flag(video.showVerified, d.videoCarousel.showVerified),
      showText: flag(video.showText, d.videoCarousel.showText),
      textLength: bounded(video.textLength, 60, 240, d.videoCarousel.textLength, 10),
      showProduct: flag(video.showProduct, d.videoCarousel.showProduct),
      showProductImage: flag(video.showProductImage, d.videoCarousel.showProductImage),
      showArrows: flag(video.showArrows, d.videoCarousel.showArrows),
      showDots: flag(video.showDots, d.videoCarousel.showDots),
    },
  };
}

/** Fixture data for the admin previews: the real storefront scripts render it, so the preview
 *  cannot drift from the storefront. Values are illustrative and labelled as such in the UI. */
export const PREVIEW_FIXTURE = {
  storeName: "Your store",
  verifiedReviewCount: 128,
  verifiedAverageRating: 4.8,
  ratingCounts: { 5: 104, 4: 18, 3: 4, 2: 1, 1: 1 },
  summary:
    "Reviewers consistently mention quick delivery and solid build quality. A few would like more colour options.",
  recommendation: "Everyday use",
  positives: ["Fast delivery", "Build quality", "Helpful support"],
  negatives: ["Limited colours"],
  reviewCountUsed: 128,
} as const;
