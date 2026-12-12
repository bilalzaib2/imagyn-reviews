// The widget catalog — one definition, shared by both renderings of /app/widgets.
//
// This lived inside app.widgets.tsx. It moved here when the screen was rebuilt behind the
// redesign flag, so the two renderings cannot drift into offering different widgets, different
// block handles or different Pro gating. Nothing about the entries themselves changed.
//
// Pure data and types only: no Prisma, no server imports, so either screen can import it.

export type WidgetCardStatus = "editable" | "theme-editor";

export interface WidgetCardDef {
  key: string;
  title: string;
  description: string;
  status: WidgetCardStatus;
  blockName?: string;
  // The block's Liquid filename (extensions/imagyn-review-widgets/blocks/{handle}.liquid) —
  // passed to app.widgets.add-to-theme.tsx, which resolves it against its own allow-list to
  // build the theme-editor deep link, so a merchant can add the block with one click instead
  // of finding it manually.
  blockHandle?: string;
  /** The surface this widget actually sits on, which decides how its preview is staged (see
   *  PREVIEW_STAGE_CLASS). Purely presentational: it gives the gallery real visual variety —
   *  a product page reads differently from a plain storefront section — instead of ten
   *  identical light-gray tiles. */
  previewContext?: "light" | "neutral" | "dark" | "product";
  /** False for the two blocks widgetInstallDetection.server.ts has no marker for
   *  (Floating Reviews, Trust Badge). Without this they'd inherit the generic "Not checked
   *  yet." reason, which reads as a failed check rather than the truth: this widget's install
   *  state simply isn't something the app detects. Presentation-only — no detection behavior
   *  changes here. */
  installDetectable?: boolean;
  /** Pro-only widgets. Presentation only: the real enforcement is in the widget's own
   *  storefront data endpoint (for the Video Reviews Carousel, api.reviews.video-carousel.tsx),
   *  so a merchant who adds the block by hand still gets nothing without the entitlement. */
  requiresPro?: boolean;
  /** Where the block belongs and how it is added, in one sentence. Shown on the card while the
   *  block is not on the live theme. */
  placementHint: string;
}

export const WIDGET_CARDS: WidgetCardDef[] = [
  {
    key: "product-reviews-widget",
    placementHint: "Add it to your product page template, below the product details.",
    title: "Product Reviews Widget",
    description: "The full review experience on product pages — summary, histogram, review list, and write-a-review form.",
    status: "editable",
    blockName: "Imagyn Reviews",
    blockHandle: "star_rating",
    previewContext: "light",
  },
  {
    key: "product-rating-badge",
    placementHint: "Add it to your product page template, under the product title.",
    title: "Product Rating Badge",
    description: "A compact star-and-count trust signal placed near the buy box.",
    status: "theme-editor",
    blockName: "Product Rating Badge",
    blockHandle: "rating_badge",
    // Sits next to the buy box, so it previews inside a product-page context.
    previewContext: "product",
  },
  {
    key: "collection-rating-badge",
    placementHint: "Switch it on under App embeds in the theme editor; it then appears on every product card.",
    title: "Collection Rating Badge",
    // One embed, enabled once, that already covers every product-grid surface on the
    // storefront — including Featured Collection sections and most Related Products
    // sections, not just plain collection/search grids. Previously listed as two
    // additional "Coming soon" cards implying they needed separate work; they don't.
    description:
      "Star ratings on product cards everywhere they appear in a grid — collection pages, search results, featured collections, and most related-product sections. One embed, enabled once in the Shopify Theme Editor.",
    status: "theme-editor",
    blockName: "Collection Ratings",
    blockHandle: "collection_rating_badges",
    previewContext: "neutral",
  },
  {
    key: "review-carousel",
    placementHint: "Add it as a section on your home page, or any page.",
    title: "Review Carousel",
    description: "A store-wide, scrollable showcase of your best real reviews — typically placed on the homepage.",
    status: "theme-editor",
    blockName: "Review Carousel",
    blockHandle: "review_carousel",
    previewContext: "neutral",
  },
  {
    key: "video-reviews-carousel",
    placementHint: "Add it as a section on your home page or a product page.",
    title: "Video Reviews Carousel",
    description:
      "A store-wide, swipeable row of your real customer video reviews — vertical-first, tap to play, typically placed on the homepage or a product page.",
    status: "theme-editor",
    blockName: "Video Reviews Carousel",
    blockHandle: "video_reviews_carousel",
    previewContext: "dark",
    // No storefront marker to detect yet, same as Floating Reviews and Trust Badge — saying
    // "not installed" would be a claim this app can't actually make.
    installDetectable: false,
    requiresPro: true,
  },
  {
    key: "store-reviews",
    placementHint: "Add it as a section on your home page, or a page of its own.",
    // Was "Store Reviews". It summarises product reviews across the store; reviews of the store
    // itself are a separate, not-yet-built feature. Key and block handle are unchanged.
    title: "Reviews Summary",
    description:
      "Your overall rating and star distribution across every product review — typically placed on the homepage.",
    status: "theme-editor",
    blockName: "Reviews Summary",
    blockHandle: "store_reviews",
    previewContext: "light",
  },
  {
    key: "floating-reviews",
    placementHint: "Switch it on under App embeds in the theme editor; it then appears on every page.",
    title: "Floating Reviews",
    description:
      "A floating reviews tab on every page of your storefront that opens a drawer with your rating, star distribution, and recent reviews. On a product page it shows that product's reviews; everywhere else, your store's. One embed, enabled once in the Shopify Theme Editor.",
    status: "theme-editor",
    blockName: "Floating Reviews",
    blockHandle: "floating_reviews",
    // The one widget that overlays the storefront rather than sitting in it — a darker stage
    // is what makes the floating tab and drawer read as "on top of the page."
    previewContext: "dark",
    // No detection marker in widgetInstallDetection.server.ts for this block.
    installDetectable: false,
  },
  {
    key: "ai-review-summary",
    placementHint: "Add it to your product page template, near the product description.",
    title: "Product AI Summary",
    description:
      "The AI-generated summary and recommendation for a product, on its own — place it anywhere on the product page without needing the full Reviews widget there too. Generate a summary first from a product's page in Imagyn Reviews. Separate from the store-wide Store AI Summary block below.",
    status: "theme-editor",
    blockName: "Product AI Summary",
    blockHandle: "ai_review_summary",
    previewContext: "light",
  },
  {
    key: "store-ai-summary",
    placementHint: "Add it as a section on your home page or About page.",
    title: "Store AI Summary",
    description:
      "One AI summary of every approved review in your store, for any page. Generate it first in Settings, under Google, SEO & AI.",
    status: "theme-editor",
    blockName: "Store AI Summary",
    blockHandle: "store_ai_summary",
    previewContext: "neutral",
  },
  {
    // Shipped in the theme extension since 2026-09-09 (blocks/trust_badge.liquid) but never
    // listed here, so merchants had no way to discover or add it from the app. Added as a real
    // card, not a new feature: the block, its settings, and trustCertification.server.ts
    // behind it are all unchanged.
    key: "trust-badge",
    placementHint: "Add it to your footer, or under the buy button on your product page template.",
    title: "Trust Badge",
    description:
      "Your rating from published Verified Buyer reviews only. While your store meets all four requirements it shows the Imagyn Certified mark; otherwise it shows the rating alone. Opens a details panel shoppers can inspect.",
    status: "theme-editor",
    blockName: "Trust Badge",
    blockHandle: "trust_badge",
    previewContext: "light",
    // No detection marker in widgetInstallDetection.server.ts for this block.
    installDetectable: false,
  },
];

/**
 * Where a card's Customize action goes, or null when the widget has no in-app editor (it is
 * configured in the Theme Editor, or, for Product Reviews, on the Widgets screen itself).
 * One map, read by both renderings of /app/widgets, so the two cannot disagree.
 */
const IN_APP_EDITOR: Record<string, string> = {
  "product-reviews-widget": "/app/widgets/product-reviews",
  "review-carousel": "/app/widgets/carousel",
  "trust-badge": "/app/widgets/storefront?widget=trustBadge",
  "product-rating-badge": "/app/widgets/storefront?widget=ratingBadge",
  "collection-rating-badge": "/app/widgets/storefront?widget=collectionBadge",
  "ai-review-summary": "/app/widgets/storefront?widget=productAiSummary",
  "store-ai-summary": "/app/widgets/storefront?widget=storeAiSummary",
  "store-reviews": "/app/widgets/storefront?widget=storeReviews",
  "floating-reviews": "/app/widgets/storefront?widget=floatingReviews",
  "video-reviews-carousel": "/app/widgets/storefront?widget=videoCarousel",
};

/** The card's editor URL with the embedded query string carried over, or null. */
export function inAppEditorHref(cardKey: string, search: string): string | null {
  const base = IN_APP_EDITOR[cardKey];
  if (!base) return null;
  const extra = search.replace(/^\?/, "");
  if (!extra) return base;
  return base.includes("?") ? `${base}&${extra}` : `${base}?${extra}`;
}
