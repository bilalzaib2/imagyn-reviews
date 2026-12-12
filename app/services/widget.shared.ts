export type WidgetType =
  | "star-rating"
  | "review-list"
  | "review-carousel"
  | "review-grid"
  | "masonry-grid"
  | "floating-badge"
  // Store-wide row holding the in-app customization of the Trust Badge, badges and AI summary
  // blocks (storefrontWidgets.shared.ts). Its WidgetSettings are the review-list defaults and
  // unused; only `storefrontWidgets` matters.
  | "storefront-widgets";

import type { CarouselSettings } from "./carouselSettings.shared";
import type { StorefrontWidgetCustomization } from "./storefrontWidgets.shared";

export interface WidgetSettings {
  widgetName: string;
  enabled: boolean;
  // "list" | "grid" | "carousel" — Grid/Carousel are Pro-only (see permissions.ts's
  // canUseMultipleWidgetThemes and widget.server.ts's getStorefrontWidgetSettings, which
  // coerces this back to "list" for a non-Pro store regardless of what's saved here).
  // Genuinely wired: see extensions/imagyn-review-widgets/blocks/star_rating.liquid's own
  // `layout` schema field and reviews-widget.js's readThemeOverrides/applyStyle — a merchant
  // can also set this directly as a native Shopify Theme Editor block setting, independent of
  // this admin-saved value; the Theme Editor's own choice takes priority when present (see
  // resolveSettings in reviews-widget.js), which is exactly why the Pro coercion has to happen
  // server-side rather than only by hiding an admin control.
  layout: string;
  placement: string;
  animation: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  starColor: string;
  buttonColor: string;
  headingFontSize: number;
  bodyFontSize: number;
  fontWeight: string;
  letterSpacing: number;
  lineHeight: number;
  borderRadius: number;
  borderWidth: number;
  shadow: string;
  padding: number;
  gap: number;
  alignment: string;
  showVerifiedBadge: boolean;
  showReviewerName: boolean;
  showDate: boolean;
  starSize: number;
  starFilled: boolean;
  starOutline: boolean;
  showLoadMoreButton: boolean;
  showWriteReviewButton: boolean;
  buttonRadius: number;
  buttonStyle: string;
  containerWidth: number;
  cardWidth: number;
  margins: number;
  verticalSpacing: number;
  customCss: string;
  enableAnimations: boolean;
  darkMode: boolean;
  /**
   * The Review Carousel's own customization, stored on the store-wide
   * `type: "review-carousel"` row. Optional on purpose: every other widget type leaves it
   * undefined, and a carousel row saved before this existed reads as undefined too — both
   * resolve through normalizeCarouselSettings to the defaults, so no stored configuration
   * ever had to be migrated. See carouselSettings.shared.ts.
   */
  carousel?: CarouselSettings;
  /** Only on the `storefront-widgets` row; see storefrontWidgets.shared.ts. */
  storefrontWidgets?: StorefrontWidgetCustomization;
  /** The Product Reviews editor's own keys (productReviewsSettings.shared.ts), stored flat on
   *  the review-list row. Optional: a row saved before they existed reads their defaults. */
  heading?: string | null;
  density?: string;
  showAverageRating?: boolean;
  showReviewCount?: boolean;
  showHistogram?: boolean;
  showRecommendation?: boolean;
  showAiSummary?: boolean;
  showGallery?: boolean;
  galleryLayout?: string;
  galleryThumbSize?: string;
  galleryAspect?: string;
  galleryMaxItems?: number;
  showAvatar?: boolean;
  showTitle?: boolean;
  showCardMedia?: boolean;
  showHelpful?: boolean;
  showReply?: boolean;
  defaultSort?: string;
  showFilters?: boolean;
  reviewsPerPage?: number;
}

const defaultSettingsByType: Record<Exclude<WidgetType, "storefront-widgets">, WidgetSettings> & Partial<Record<WidgetType, WidgetSettings>> = {
  "star-rating": {
    widgetName: "Star Rating",
    enabled: true,
    layout: "list",
    placement: "product-header",
    animation: "fade",
    primaryColor: "#111111",
    accentColor: "#4B7A6A",
    backgroundColor: "#FFFFFF",
    textColor: "#111111",
    borderColor: "#E7E4DA",
    starColor: "#111111",
    buttonColor: "#111111",
    headingFontSize: 18,
    bodyFontSize: 14,
    fontWeight: "600",
    letterSpacing: 0,
    lineHeight: 1.5,
    borderRadius: 18,
    borderWidth: 1,
    shadow: "soft",
    padding: 20,
    gap: 16,
    alignment: "left",
    showVerifiedBadge: true,
    showReviewerName: true,
    showDate: true,
    starSize: 18,
    starFilled: true,
    starOutline: false,
    showLoadMoreButton: false,
    showWriteReviewButton: false,
    buttonRadius: 999,
    buttonStyle: "solid",
    containerWidth: 680,
    cardWidth: 320,
    margins: 24,
    verticalSpacing: 16,
    customCss: "",
    enableAnimations: true,
    darkMode: false,
  },
  "review-list": {
    widgetName: "Review List",
    enabled: true,
    layout: "list",
    placement: "product-body",
    animation: "fade",
    primaryColor: "#111111",
    accentColor: "#4B7A6A",
    backgroundColor: "#FFFFFF",
    textColor: "#111111",
    borderColor: "#E7E4DA",
    starColor: "#111111",
    buttonColor: "#111111",
    headingFontSize: 20,
    bodyFontSize: 14,
    fontWeight: "500",
    letterSpacing: 0,
    lineHeight: 1.6,
    borderRadius: 20,
    borderWidth: 1,
    shadow: "soft",
    padding: 24,
    gap: 18,
    alignment: "left",
    showVerifiedBadge: true,
    showReviewerName: true,
    showDate: true,
    starSize: 16,
    starFilled: true,
    starOutline: false,
    showLoadMoreButton: true,
    showWriteReviewButton: true,
    buttonRadius: 999,
    buttonStyle: "solid",
    containerWidth: 920,
    cardWidth: 320,
    margins: 24,
    verticalSpacing: 20,
    customCss: "",
    enableAnimations: true,
    darkMode: false,
  },
  "review-carousel": {
    widgetName: "Review Carousel",
    enabled: true,
    layout: "list",
    placement: "homepage-featured",
    animation: "slide",
    primaryColor: "#111111",
    accentColor: "#4B7A6A",
    backgroundColor: "#FFFFFF",
    textColor: "#111111",
    borderColor: "#E7E4DA",
    starColor: "#111111",
    buttonColor: "#111111",
    headingFontSize: 22,
    bodyFontSize: 14,
    fontWeight: "500",
    letterSpacing: 0,
    lineHeight: 1.6,
    borderRadius: 24,
    borderWidth: 1,
    shadow: "medium",
    padding: 24,
    gap: 20,
    alignment: "center",
    showVerifiedBadge: true,
    showReviewerName: true,
    showDate: true,
    starSize: 16,
    starFilled: true,
    starOutline: false,
    showLoadMoreButton: false,
    showWriteReviewButton: true,
    buttonRadius: 999,
    buttonStyle: "outline",
    containerWidth: 980,
    cardWidth: 300,
    margins: 32,
    verticalSpacing: 20,
    customCss: "",
    enableAnimations: true,
    darkMode: false,
  },
  "review-grid": {
    widgetName: "Review Grid",
    enabled: true,
    layout: "list",
    placement: "homepage-grid",
    animation: "fade",
    primaryColor: "#111111",
    accentColor: "#4B7A6A",
    backgroundColor: "#FFFFFF",
    textColor: "#111111",
    borderColor: "#E7E4DA",
    starColor: "#111111",
    buttonColor: "#111111",
    headingFontSize: 20,
    bodyFontSize: 14,
    fontWeight: "500",
    letterSpacing: 0,
    lineHeight: 1.6,
    borderRadius: 22,
    borderWidth: 1,
    shadow: "soft",
    padding: 20,
    gap: 20,
    alignment: "left",
    showVerifiedBadge: true,
    showReviewerName: true,
    showDate: true,
    starSize: 16,
    starFilled: true,
    starOutline: false,
    showLoadMoreButton: true,
    showWriteReviewButton: false,
    buttonRadius: 14,
    buttonStyle: "ghost",
    containerWidth: 1040,
    cardWidth: 280,
    margins: 28,
    verticalSpacing: 18,
    customCss: "",
    enableAnimations: true,
    darkMode: false,
  },
  "masonry-grid": {
    widgetName: "Masonry Grid",
    enabled: true,
    layout: "list",
    placement: "collection-highlight",
    animation: "stagger",
    primaryColor: "#111111",
    accentColor: "#4B7A6A",
    backgroundColor: "#FFFFFF",
    textColor: "#111111",
    borderColor: "#E7E4DA",
    starColor: "#111111",
    buttonColor: "#111111",
    headingFontSize: 20,
    bodyFontSize: 14,
    fontWeight: "500",
    letterSpacing: 0,
    lineHeight: 1.65,
    borderRadius: 24,
    borderWidth: 1,
    shadow: "soft",
    padding: 20,
    gap: 16,
    alignment: "left",
    showVerifiedBadge: true,
    showReviewerName: true,
    showDate: true,
    starSize: 16,
    starFilled: true,
    starOutline: false,
    showLoadMoreButton: true,
    showWriteReviewButton: false,
    buttonRadius: 14,
    buttonStyle: "solid",
    containerWidth: 1080,
    cardWidth: 260,
    margins: 28,
    verticalSpacing: 16,
    customCss: "",
    enableAnimations: true,
    darkMode: false,
  },
  "floating-badge": {
    widgetName: "Floating Badge",
    enabled: true,
    layout: "list",
    placement: "floating-corner",
    animation: "lift",
    primaryColor: "#111111",
    accentColor: "#4B7A6A",
    backgroundColor: "#FFFFFF",
    textColor: "#111111",
    borderColor: "#E7E4DA",
    starColor: "#111111",
    buttonColor: "#111111",
    headingFontSize: 18,
    bodyFontSize: 13,
    fontWeight: "600",
    letterSpacing: 0,
    lineHeight: 1.4,
    borderRadius: 999,
    borderWidth: 1,
    shadow: "medium",
    padding: 18,
    gap: 12,
    alignment: "center",
    showVerifiedBadge: false,
    showReviewerName: false,
    showDate: false,
    starSize: 14,
    starFilled: true,
    starOutline: false,
    showLoadMoreButton: false,
    showWriteReviewButton: true,
    buttonRadius: 999,
    buttonStyle: "solid",
    containerWidth: 320,
    cardWidth: 260,
    margins: 24,
    verticalSpacing: 12,
    customCss: "",
    enableAnimations: true,
    darkMode: false,
  },
};

// The storefront-widgets row reuses the review-list defaults; its WidgetSettings fields are
// never read.
defaultSettingsByType["storefront-widgets"] = { ...defaultSettingsByType["review-list"], widgetName: "Storefront widgets" };

export const cloneWidgetSettings = (settings: WidgetSettings): WidgetSettings => JSON.parse(JSON.stringify(settings)) as WidgetSettings;

export const getDefaultWidgetSettings = (type: WidgetType): WidgetSettings =>
  cloneWidgetSettings(defaultSettingsByType[type] ?? defaultSettingsByType["review-list"]);

export const normalizeWidgetType = (type: string | null | undefined): WidgetType => {
  const candidate = type as WidgetType | undefined;
  if (candidate && candidate in defaultSettingsByType) {
    return candidate;
  }
  return "review-list";
};