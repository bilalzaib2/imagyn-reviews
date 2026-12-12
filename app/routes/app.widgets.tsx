import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react";
import { useFetcher, useLoaderData, useLocation, useNavigation, useRevalidator, useRouteError } from "react-router";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { ActionList, Checkbox, Frame, Popover, Toast } from "@shopify/polaris";

import { Button } from "../components/ui/Button";
import { Container } from "../components/ui/Container";
import { PreviewFrame } from "../components/ui/PreviewFrame";
import { SettingsBreadcrumb } from "../components/ui/SettingsBreadcrumb";
import { Text } from "../components/ui/Text";
import { authenticateAdminDeduped } from "../services/auth-dedupe.server";
import { getOrCreateStore } from "../services/store.server";
import { getStorePermissions } from "../services/permissions";
import { formatPlanPrice, getPlan } from "../services/billing/plans";
import { getStorefrontAppearance } from "../services/appearance.server";
import { getDefaultAppearanceTokens, type AppearanceTokens } from "../services/appearance.shared";
import { widgetService } from "../services/widget.server";
import { getDefaultWidgetSettings, type WidgetSettings, type WidgetType } from "../services/widget.shared";
import type { WidgetRecord } from "../services/widget.server";
import { getTrustCertification } from "../services/trustCertification.server";
import { detectWidgetInstallStatus, type WidgetInstallKey, type WidgetInstallStatus } from "../services/widgetInstallDetection.server";
import { WIDGET_CARDS, inAppEditorHref, type WidgetCardDef } from "../components/widgets/widgetCatalog.shared";
import { themeEditorHref } from "../services/themeEditorLink.shared";
import { WidgetsScreen } from "../components/widgets/WidgetsScreen";
import { useRedesignEnabled } from "../components/ui/useRedesignEnabled";
import shellStyles from "../styles/app.shell.module.css";
import styles from "../styles/app.widgets.module.css";

type ActionData = {
  ok: boolean;
  error?: string;
  message?: string;
  widgetId?: string;
};

type LoaderData = {
  widgets: WidgetRecord[];
  shop: string;
  error: string | null;
  // Gates Grid/Carousel — see widget.server.ts's getStorefrontWidgetSettings for why the real
  // enforcement lives server-side, not just in whether this page shows the option.
  canUseMultipleWidgetThemes: boolean;
  /** Gates the Video Reviews Carousel card's lock state. Enforcement itself lives in
   *  api.reviews.video-carousel.tsx — this only decides what the gallery shows. */
  canUseVideoReviewsCarousel: boolean;
  /** Canonical Pro plan name/price, read from billing/plans.ts so the lock copy can never
   *  advertise a stale figure. */
  proPlan: { name: string; price: number; currencyCode: string };
  appearanceTokens: AppearanceTokens;
  installStatus: Record<WidgetInstallKey, WidgetInstallStatus>;
  /** The store's Imagyn Certified status ("paused" when hidden by the merchant), or null when
   *  it has never been checked. Shown on the Trust Badge card. */
  certificationStatus: string | null;
  apiKey: string;
};

// Reads the live plan definition rather than restating a price in the UI — billing/plans.ts
// is the single source of truth, and a figure duplicated here would silently go stale the
// next time pricing changes.
function proPlanSummary() {
  const plan = getPlan("growth");
  return { name: plan.name, price: plan.price, currencyCode: plan.currencyCode };
}

const UNKNOWN_INSTALL_STATUS: WidgetInstallStatus = { state: "unknown", reason: "Not checked yet." };
const fallbackInstallStatus: Record<WidgetInstallKey, WidgetInstallStatus> = {
  "product-reviews-widget": UNKNOWN_INSTALL_STATUS,
  "product-rating-badge": UNKNOWN_INSTALL_STATUS,
  "collection-rating-badge": UNKNOWN_INSTALL_STATUS,
  "review-carousel": UNKNOWN_INSTALL_STATUS,
  "store-reviews": UNKNOWN_INSTALL_STATUS,
  "ai-review-summary": UNKNOWN_INSTALL_STATUS,
  "store-ai-summary": UNKNOWN_INSTALL_STATUS,
};

type PageView = "gallery" | "customize";

// The theme extension ships ten real, installable blocks (see
// extensions/imagyn-review-widgets/blocks/*.liquid — names below match their Shopify
// block names exactly). Only "review-list" is wired to admin-editable settings today
// (getStorefrontWidgetSettings always resolves that one type); Product Rating Badge,
// Collection Rating Badge, Review Carousel, and Floating Reviews are
// configured entirely in the Shopify Theme Editor (Floating Reviews additionally inherits
// Brand Studio like every other widget) and have no in-app settings to open, so their cards
// link out
// instead of pretending to have a working Customize flow (Review Carousel's
// Showcase's real settings — heading, etc. — live in each block's own schema, editable
// there).
//
// "Featured Collection Badge" and "Related Products Badge" were previously listed as
// separate, unimplemented ("reserved") cards. They are not a distinct feature: Collection
// Rating Badge's own schema text and its collection-rating-badges.js DOM-scan are already
// theme-section-agnostic — they inject onto any Dawn-style product card found anywhere on
// the page, confirmed live on a real merchant (Katran): 16 visible badges rendered on the
// homepage's Featured Collection grid using the exact same Collection Ratings embed used on
// plain collection pages, with zero separate placement or code. Keeping two "Coming soon"
// cards for a surface the shipped block already covers was the actual bug — see this card's
// description below, which now says so explicitly instead of implying it's still pending.


const sampleReviews = [
  {
    id: "r1",
    name: "Ava Patel",
    date: "Jun 12, 2026",
    verified: true,
    title: "Elegant and surprisingly fast",
    body: "Setup took minutes and the storefront presentation feels much more premium than our previous reviews app.",
    rating: 5,
  },
  {
    id: "r2",
    name: "Luca Moretti",
    date: "Jun 9, 2026",
    verified: true,
    title: "Clean design, better conversion",
    body: "The widget blends into our theme naturally and customers are actually spending time reading the reviews now.",
    rating: 5,
  },
  {
    id: "r3",
    name: "Harper Chen",
    date: "May 28, 2026",
    verified: false,
    title: "Feels native to Shopify",
    body: "The controls are simple for merchants but still flexible enough to tune the experience exactly how we want.",
    rating: 4,
  },
];

const REVIEWS_WIDGET_TYPE: WidgetType = "review-list";

// Same staggered-entrance convention already established on the Dashboard/Reviews pages
// (shellStyles.reveal + an inline --reveal-delay custom property) — reused here rather than a
// bespoke gallery animation, so every card settles in as one considered moment.
const revealStyle = (stepIndex: number): CSSProperties => ({ "--reveal-delay": `${stepIndex * 50}ms` }) as CSSProperties;

export const loader = async ({ request }: LoaderFunctionArgs): Promise<LoaderData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);

  try {
    // Detection hits the merchant's own live storefront (see widgetInstallDetection.server.ts)
    // — kept out of the main Promise.all and given its own catch so a slow/unreachable
    // storefront degrades to "unknown" for every widget instead of failing the whole page.
    const [widgets, permissions, appearanceTokens, installStatus, trust] = await Promise.all([
      widgetService.listWidgets(store.id),
      getStorePermissions(store.id),
      getStorefrontAppearance(store.id),
      detectWidgetInstallStatus(session.shop, store.id).catch(() => fallbackInstallStatus),
      // Cache read only; the Trust Badge card states the store's real certification status
      // instead of letting its artwork imply one.
      getTrustCertification(store.id).catch(() => null),
    ]);

    return {
      widgets,
      shop: session.shop,
      error: null,
      canUseMultipleWidgetThemes: permissions.canUseMultipleWidgetThemes,
      canUseVideoReviewsCarousel: permissions.canUseVideoReviewsCarousel,
      proPlan: proPlanSummary(),
      appearanceTokens,
      installStatus,
      certificationStatus: trust ? (trust.paused ? "paused" : trust.status) : null,
      // The app's public client id (also in every admin page's App Bridge tag); builds the
      // theme-editor deep links (themeEditorLink.shared.ts).
      apiKey: process.env.SHOPIFY_API_KEY || "",
    };
  } catch (error) {
    return {
      widgets: [],
      shop: session.shop,
      error: error instanceof Error ? error.message : "Unable to load widgets.",
      canUseMultipleWidgetThemes: false,
      canUseVideoReviewsCarousel: false,
      proPlan: proPlanSummary(),
      appearanceTokens: getDefaultAppearanceTokens(),
      installStatus: fallbackInstallStatus,
      certificationStatus: null,
      apiKey: process.env.SHOPIFY_API_KEY || "",
    };
  }
};

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);

  const formData = await request.formData();
  const intent = String(formData.get("_intent") || "");

  try {
    if (intent === "save") {
      const widgetId = String(formData.get("widgetId") || "");
      const widgetName = String(formData.get("widgetName") || "");
      const type = String(formData.get("type") || "review-list") as WidgetType;
      const settings = JSON.parse(String(formData.get("settings") || "{}")) as WidgetSettings;

      // Defense in depth — the admin UI never offers a non-"list" layout control, but a
      // direct POST bypassing it shouldn't be able to set one on a non-Pro store either. See
      // widget.server.ts's getStorefrontWidgetSettings for the storefront-side coercion.
      if (settings.layout && settings.layout !== "list") {
        const permissions = await getStorePermissions(store.id);
        if (!permissions.canUseMultipleWidgetThemes) {
          settings.layout = "list";
        }
      }

      if (widgetId) {
        const updated = await widgetService.updateWidget(store.id, widgetId, {
          name: widgetName,
          type,
          settings,
        });
        return { ok: true, message: "Widget saved.", widgetId: updated.id };
      }

      const created = await widgetService.createWidget({
        storeId: store.id,
        name: widgetName,
        type,
        settings,
      });
      return { ok: true, message: "Widget created.", widgetId: created.id };
    }

    if (intent === "duplicate") {
      const widgetId = String(formData.get("widgetId") || "");
      if (!widgetId) {
        return { ok: false, error: "Save the widget before duplicating it." };
      }

      const duplicate = await widgetService.duplicateWidget(store.id, widgetId);
      return { ok: true, message: "Widget duplicated.", widgetId: duplicate.id };
    }

    if (intent === "delete") {
      const widgetId = String(formData.get("widgetId") || "");
      if (!widgetId) {
        return { ok: false, error: "Select a widget to delete." };
      }

      await widgetService.deleteWidget(store.id, widgetId);
      return { ok: true, message: "Widget deleted." };
    }

    if (intent === "reset") {
      const widgetId = String(formData.get("widgetId") || "");
      if (!widgetId) {
        return { ok: false, error: "Save the widget before resetting it." };
      }

      const reset = await widgetService.resetWidget(store.id, widgetId);
      return { ok: true, message: "Widget reset to defaults.", widgetId: reset.id };
    }

    return { ok: false, error: "Unsupported widget action." };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unable to complete widget action.",
    };
  }
};

function InspectorSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.inspectorSection}>
      <h3 className={styles.inspectorSectionTitle}>{title}</h3>
      <div className={styles.inspectorSectionBody}>{children}</div>
    </div>
  );
}

function renderStars(count: number, size: number, color: string) {
  return Array.from({ length: 5 }, (_, index) => {
    const active = index < count;
    return (
      <span key={index} style={{ fontSize: `${size}px`, color: active ? color : `${color}66`, lineHeight: 1 }}>
        ★
      </span>
    );
  });
}

// Every color/radius/font value here comes from the store's real, saved Appearance System
// tokens (Brand Studio) — the actual source of truth the live storefront resolves to, per
// reviews-widget.css's Appearance-first CSS variable fallback chain. This preview no longer
// reads WidgetSettings' own color/typography/spacing fields at all: those are legacy and, for
// this widget, always superseded by Appearance on the real storefront (see reviews-widget.css),
// so styling this preview from them would show a merchant something they'd never actually see.
// Review name/title/body text is still representative sample copy, not live data — matching
// how a settings preview conventionally works, distinct from the styling engine above it.
function ReviewPreviewCard({
  tokens,
  settings,
  review,
}: {
  tokens: AppearanceTokens;
  settings: WidgetSettings;
  review: (typeof sampleReviews)[number];
}) {
  const textColor = tokens.colors.textColor ?? "#111111";

  return (
    <div
      className={styles.previewCard}
      style={{
        background: tokens.colors.surfaceColor,
        color: textColor,
        borderColor: tokens.colors.borderColor,
        borderRadius: `${tokens.corners.radius}px`,
        borderWidth: `${tokens.borders.width}px`,
        padding: "20px",
        gap: "12px",
      }}
    >
      <div className={styles.previewCardHeader}>
        <div className={styles.previewIdentity}>
          <span>{review.name}</span>
          {settings.showVerifiedBadge && review.verified ? (
            <span className={styles.previewVerified}>
              <svg className={styles.previewVerifiedIcon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <circle cx="10" cy="10" r="10" fill="currentColor" />
                <path d="M6 10.4 8.7 13 14 7.5" stroke={tokens.colors.surfaceColor} strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className={styles.previewVerifiedLabel}>Verified Buyer</span>
            </span>
          ) : null}
          <span>{review.date}</span>
        </div>
        <div className={styles.previewStars}>{renderStars(review.rating, 15, tokens.colors.starColor)}</div>
      </div>
      <div className={styles.previewBodyBlock}>
        <div style={{ fontSize: `${18 * tokens.typography.scale}px`, fontWeight: 600 }}>{review.title}</div>
        <p style={{ fontSize: `${14 * tokens.typography.scale}px`, lineHeight: 1.6, margin: 0 }}>{review.body}</p>
      </div>
    </div>
  );
}

// Review Carousel's gallery-card thumbnail — reuses ReviewPreviewCard (the same real-structure
// card the Product Reviews Widget's own thumbnail renders below) laid out as a fixed-width
// horizontal row instead of a grid/list, so the gallery card reads as an actual carousel
// snapshot rather than the generic star-row placeholder every other "theme-editor" card gets
// (see the WIDGET_CARDS.map branch below). 260px card width matches the real storefront
// carousel's own slide width (imagyn-component-carousel.css's .imagyn-carousel__slide), so the
// preview's proportions match what a merchant actually sees after adding the block.
function CarouselThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  const textColor = tokens.colors.textColor ?? "#111111";

  return (
    <div className={styles.carouselPreviewTrack}>
      {sampleReviews.map((review, index) => (
        <div
          key={review.id}
          className={styles.carouselPreviewCard}
          style={{
            background: tokens.colors.surfaceColor,
            borderColor: tokens.colors.borderColor,
            borderRadius: `${tokens.corners.radius}px`,
          }}
        >
          {/* The real carousel is media-first — getFeaturedReviews deliberately pulls reviews
              that actually have photos or video ahead of text-only ones (see its own comment),
              so a media tile is the honest representation of a typical slide. The third card
              is text-only, because the same function falls back to text reviews once media
              ones are exhausted. */}
          {index < 2 ? (
            <span
              className={styles.carouselPreviewMedia}
              style={{ borderRadius: `${Math.max(tokens.corners.radius - 2, 2)}px` }}
              aria-hidden="true"
            />
          ) : null}
          <span className={styles.previewStars}>{renderStars(review.rating, 9, tokens.colors.starColor)}</span>
          <span className={styles.carouselPreviewTitle} style={{ color: textColor }}>
            {review.title}
          </span>
          <span className={styles.carouselPreviewName}>{review.name}</span>
        </div>
      ))}
    </div>
  );
}

// Product Rating Badge's gallery thumbnail — matches rating-badge.js's actual rendered
// structure exactly: star row, then a bold numeric average, then a muted "(N reviews)"
// count — not just a bare star row. rating-badge.js's own markup has no separate
// "average" element unless totalReviews > 0, which is always true for this representative
// preview (a badge with zero reviews is designed to hide itself entirely on the real
// storefront — showing that state here would just be an empty box, not useful as a preview).
function RatingBadgeThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  const sampleAverage = 4.6;
  const sampleCount = 128;

  return (
    <div className={styles.ratingBadgePreviewRow}>
      <span className={styles.previewStars}>{renderStars(Math.round(sampleAverage), 15, tokens.colors.starColor)}</span>
      <span className={styles.ratingBadgePreviewAverage} style={{ color: tokens.colors.textColor ?? "#111111" }}>
        {sampleAverage.toFixed(1)}
      </span>
      <span className={styles.ratingBadgePreviewCount}>({sampleCount} reviews)</span>
    </div>
  );
}

// Collection Rating Badge's gallery thumbnail — the real block never renders as an isolated
// badge; it's injected as its own row directly beneath the price on an existing product
// card (collection-rating-badges.js's findPriceAnchor + collection-rating-badges.css's
// centered, full-width row — see both for the placement/centering this preview mirrors).
// Shown here inside a small mock product card, since a bare badge with nothing around it
// wouldn't communicate that context at all. Card chrome (image/title/price) is
// representative-only; the badge row's structure/centering/star treatment matches the real
// embed exactly, including its lack of a separate numeric average (Collection Ratings only
// ever shows stars + count, unlike Product Rating Badge's average+count).
function CollectionBadgeThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  const sampleCount = 24;

  return (
    <div className={styles.collectionBadgeMockCard}>
      <div className={styles.collectionBadgeMockImage} aria-hidden="true" />
      <div className={styles.collectionBadgeMockTitle} style={{ color: tokens.colors.textColor ?? "#111111" }}>
        Coastal Cotton Tee
      </div>
      <div className={styles.collectionBadgeMockPrice} style={{ color: tokens.colors.textColor ?? "#111111" }}>
        $48.00
      </div>
      <div className={styles.collectionBadgeMockBadgeRow}>
        <span className={styles.previewStars}>{renderStars(5, 13, tokens.colors.starColor)}</span>
        <span className={styles.collectionBadgeMockCount}>({sampleCount})</span>
      </div>
    </div>
  );
}

// Gallery thumbnail for the Video Reviews Carousel. Deliberately abstract: vertical media
// tiles with a play affordance, no invented reviewer names, quotes, ratings or thumbnails.
// The real widget only ever renders a store's own approved video reviews, and a preview that
// mocked those up would be showing a merchant content they do not have.
function VideoCarouselThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  return (
    <div className={styles.videoPreviewTrack}>
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className={styles.videoPreviewCard}
          style={{
            background: tokens.colors.surfaceColor,
            borderColor: tokens.colors.borderColor,
            borderRadius: `${tokens.corners.radius}px`,
          }}
        >
          <span
            className={styles.videoPreviewMedia}
            style={{ borderRadius: `${Math.max(tokens.corners.radius - 2, 2)}px` }}
            aria-hidden="true"
          >
            <span className={styles.videoPreviewPlay} />
          </span>
        </div>
      ))}
    </div>
  );
}

// AI Review Summary's gallery thumbnail — the same two-line summary/recommendation copy
// the real block renders (ai-review-summary.js's renderAiSummary), with representative
// sample text standing in for a merchant's real generated summary.
function AiSummaryThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  return (
    <div className={styles.aiSummaryPreviewBlock}>
      <span className={styles.aiSummaryPreviewLabel}>Product AI Summary</span>
      <p className={styles.aiSummaryPreviewText} style={{ color: tokens.colors.textColor ?? "#111111" }}>
        Customers consistently praise the fit and fabric quality, with several noting it runs slightly small.
      </p>
      <p className={styles.aiSummaryPreviewRecommendation}>
        <strong>Recommended for:</strong> everyday wear, sized up
      </p>
    </div>
  );
}

// Store AI Summary's gallery thumbnail — same visual component as AiSummaryThumbnailPreview
// above, with store-level sample copy (no per-product recommendation line, matching the real
// block's renderAiSummary in store-ai-summary.js) so this card can't be mistaken for the
// per-product AI Review Summary card right above it.
function StoreAiSummaryThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  return (
    <div className={styles.aiSummaryPreviewBlock}>
      <span className={styles.aiSummaryPreviewLabel}>Store AI Summary</span>
      <p className={styles.aiSummaryPreviewText} style={{ color: tokens.colors.textColor ?? "#111111" }}>
        Customers across every product love the fast shipping and consistent quality, with a few requesting more
        size options.
      </p>
      <p className={styles.aiSummaryPreviewRecommendation}>Based on 128 approved reviews</p>
    </div>
  );
}

// Store Reviews' gallery preview — mirrors store-reviews.js's own three-part horizontal grid
// (rating column, distribution column, CTA column), which is the layout a merchant actually
// gets after adding the block. The five histogram rows use the same 5→1 descending order and
// proportional bar fills renderHistogram produces; the counts are representative sample data,
// like every other preview on this page.
const STORE_REVIEWS_PREVIEW_DISTRIBUTION = [
  { stars: 5, count: 91 },
  { stars: 4, count: 24 },
  { stars: 3, count: 8 },
  { stars: 2, count: 3 },
  { stars: 1, count: 2 },
];

function StoreReviewsThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  const textColor = tokens.colors.textColor ?? "#111111";
  const total = STORE_REVIEWS_PREVIEW_DISTRIBUTION.reduce((sum, row) => sum + row.count, 0);
  const max = Math.max(...STORE_REVIEWS_PREVIEW_DISTRIBUTION.map((row) => row.count));

  return (
    <div className={styles.storeReviewsPreview}>
      <div className={styles.storeReviewsPreviewRating}>
        <span className={styles.storeReviewsPreviewAverage} style={{ color: textColor }}>
          4.7
        </span>
        <span className={styles.previewStars}>{renderStars(5, 13, tokens.colors.starColor)}</span>
        <span className={styles.storeReviewsPreviewCount}>Based on {total} store reviews</span>
      </div>
      <div className={styles.storeReviewsPreviewDistribution}>
        {STORE_REVIEWS_PREVIEW_DISTRIBUTION.map((row) => (
          <div key={row.stars} className={styles.storeReviewsPreviewRow}>
            <span className={styles.storeReviewsPreviewRowLabel} aria-hidden="true">
              {renderStars(row.stars, 8, tokens.colors.starColor)}
            </span>
            <span className={styles.storeReviewsPreviewTrack}>
              <span
                className={styles.storeReviewsPreviewFill}
                style={{ width: `${Math.round((row.count / max) * 100)}%`, background: tokens.colors.starColor }}
              />
            </span>
          </div>
        ))}
      </div>
      <div className={styles.storeReviewsPreviewCta}>
        <span
          className={styles.storeReviewsPreviewButton}
          style={{ borderColor: tokens.colors.borderColor, borderRadius: `${tokens.corners.radius}px`, color: textColor }}
        >
          Shop and review
        </span>
      </div>
    </div>
  );
}

// Floating Reviews' gallery preview — the one widget that overlays the storefront instead of
// sitting inside it, so this shows both halves of what a merchant is actually enabling: the
// fixed side tab (star + rating + label, exactly what renderTabContents builds) and the drawer
// it opens (header with average/stars/count, then review rows), matching
// floating-reviews.js's renderPanelContents. Staged over a dark mock page so the overlay
// relationship is legible at thumbnail size.
function FloatingReviewsThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  const textColor = tokens.colors.textColor ?? "#111111";

  return (
    <div className={styles.floatingPreview}>
      <div className={styles.floatingPreviewPage} aria-hidden="true">
        <span className={styles.floatingPreviewPageBar} />
        <span className={styles.floatingPreviewPageBlock} />
        <span className={styles.floatingPreviewPageBarShort} />
      </div>

      <div
        className={styles.floatingPreviewDrawer}
        style={{ background: tokens.colors.surfaceColor, borderColor: tokens.colors.borderColor }}
      >
        <div className={styles.floatingPreviewDrawerHeader}>
          <span className={styles.floatingPreviewDrawerTitle} style={{ color: textColor }}>
            Reviews
          </span>
          <span className={styles.floatingPreviewDrawerClose} aria-hidden="true">
            ×
          </span>
        </div>
        <div className={styles.floatingPreviewSummary}>
          <span className={styles.floatingPreviewAverage} style={{ color: textColor }}>
            4.7
          </span>
          <span className={styles.previewStars}>{renderStars(5, 10, tokens.colors.starColor)}</span>
          <span className={styles.floatingPreviewCount}>128 reviews</span>
        </div>
        {sampleReviews.slice(0, 2).map((review) => (
          <div key={review.id} className={styles.floatingPreviewReview}>
            <span className={styles.previewStars}>{renderStars(review.rating, 9, tokens.colors.starColor)}</span>
            <span className={styles.floatingPreviewReviewName} style={{ color: textColor }}>
              {review.name}
            </span>
            <span className={styles.floatingPreviewReviewBody}>{review.title}</span>
          </div>
        ))}
      </div>

      <span
        className={styles.floatingPreviewTab}
        style={{ background: tokens.colors.surfaceColor, borderColor: tokens.colors.borderColor, color: textColor }}
      >
        <span style={{ color: tokens.colors.starColor }}>★</span>
        <span>4.7</span>
        <span className={styles.floatingPreviewTabLabel}>Reviews</span>
      </span>
    </div>
  );
}

// Trust Badge's gallery preview — matches trust-badge.js's rendered button exactly: star row,
// numeric rating, "(N verified reviews)", then the Certified chip. The wording "verified
// reviews" is load-bearing and deliberately not shortened: this badge counts verified
// purchases only, which is the entire distinction from the plain Rating Badge card above.
// The Certified chip is shown here because that is the state a merchant is deciding whether
// to display; on a real storefront it only ever renders when the store is genuinely certified
// (see the block's own header comment and api.reviews.trust.tsx).
function TrustBadgeThumbnailPreview({ tokens }: { tokens: AppearanceTokens }) {
  const textColor = tokens.colors.textColor ?? "#111111";

  return (
    <div
      className={styles.trustBadgePreview}
      style={{ borderColor: tokens.colors.borderColor, borderRadius: `${tokens.corners.radius}px` }}
    >
      <span className={styles.previewStars}>{renderStars(5, 14, tokens.colors.starColor)}</span>
      <span className={styles.trustBadgePreviewRating} style={{ color: textColor }}>
        4.8
      </span>
      <span className={styles.trustBadgePreviewCount}>(96 verified reviews)</span>
      <span className={styles.trustBadgePreviewCertified}>
        <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" focusable="false">
          <path d="M10 1.5 12.4 4l3.4-.2.2 3.4L18.5 10l-2.5 2.4.2 3.4-3.4.2L10 18.5 7.6 16l-3.4.2-.2-3.4L1.5 10 4 7.6l-.2-3.4 3.4.2z" />
          <path d="M6.6 10.2 8.9 12.5 13.4 8" stroke="#ffffff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Certified
      </span>
    </div>
  );
}

// The Product Reviews editor's preview: the real storefront widget (reviews-widget.js and its
// stylesheets, in widget-preview.storefront.tsx), fed the unsaved settings and the store's
// Brand Studio tokens — not a drawing of it, so what the merchant tunes is what shoppers see.
function ProductReviewsLivePreview({ tokens, settings }: { tokens: AppearanceTokens; settings: WidgetSettings }) {
  const message = useMemo(
    () => ({ source: "imagyn-widget-draft", widgetSettings: settings, customization: {}, appearance: tokens }),
    [settings, tokens],
  );

  return (
    <PreviewFrame
      src="/widget-preview/storefront?widget=reviews"
      message={message}
      readySource="imagyn-widget-preview-ready"
      title="Product Reviews preview"
      caveat="Drawn by your storefront's own widget code with sample reviews."
    />
  );
}

function WidgetPreview({ tokens, settings }: { tokens: AppearanceTokens; settings: WidgetSettings }) {
  const layoutReviews = settings.layout === "grid" ? sampleReviews : sampleReviews.slice(0, settings.layout === "carousel" ? 2 : 3);

  return (
    // The browser-chrome frame AROUND the storefront preview is Imagyn admin chrome, so it
    // follows the app's own muted-surface token (neutral gray since the 2026-09-25 grayscale
    // pass — it was a hardcoded warm beige, #F5F4EF). The storefront canvas inside it stays
    // literal white below: that one is standing in for a merchant's real storefront page, not
    // for our UI, so it must not follow our admin palette.
    <div className={styles.previewFrame} style={{ background: "var(--color-surface-muted)" }}>
      <div className={styles.previewBrowserBar}>
        <span />
        <span />
        <span />
      </div>
      <div className={styles.previewStorefront} style={{ background: "#FFFFFF", padding: "24px" }}>
        <div className={styles.previewProductShell}>
          <div className={styles.previewProductHeader}>
            <Text as="h2" variant="headingLg">
              Coastal Cotton Tee
            </Text>
            <Text as="p" variant="body" tone="muted">
              Premium basics with a calm, storefront-native review presentation.
            </Text>
          </div>

          <div className={settings.layout === "grid" ? styles.gridPreview : styles.listPreview}>
            {layoutReviews.map((review) => (
              <ReviewPreviewCard key={review.id} tokens={tokens} settings={settings} review={review} />
            ))}
          </div>

          <div className={styles.previewActions}>
            {settings.showWriteReviewButton ? (
              <button
                type="button"
                className={styles.previewButton}
                style={{
                  background: tokens.buttons.style === "solid" ? tokens.colors.starColor : "transparent",
                  color: tokens.buttons.style === "solid" ? tokens.colors.surfaceColor : tokens.colors.starColor,
                  borderColor: tokens.colors.starColor,
                  borderRadius: `${tokens.corners.radius}px`,
                }}
              >
                Write Review
              </button>
            ) : null}
            {settings.showLoadMoreButton ? (
              <button
                type="button"
                className={styles.previewButton}
                style={{
                  background: "transparent",
                  color: tokens.colors.textColor ?? "#111111",
                  borderColor: tokens.colors.borderColor,
                  borderRadius: `${tokens.corners.radius}px`,
                }}
              >
                Load More
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

// One place to turn a WidgetInstallStatus into what the card actually renders — the single
// spot that guarantees an installed widget can never show "Add to Theme" (see
// widgetInstallDetection.server.ts's docblock), since every card branch below calls this
// instead of building its own label/pill logic.
// One place that answers "what does this widget look like," keyed by card. Replaces the long
// inline ternary chain the gallery used to carry, so adding a widget means adding a card def
// plus one entry here — and so every card is guaranteed to have a real preview rather than
// silently falling through to nothing, which is exactly how Store Reviews and Floating Reviews
// ended up as text-only cards.
//
// `scaled` marks the one preview that is a full storefront mockup shrunk to thumbnail size
// (the Product Reviews Widget's live WidgetPreview). Everything else is drawn at its natural
// size for this stage, because shrinking an already-compact component just makes it
// unreadable.
function renderWidgetPreview(cardKey: string, tokens: AppearanceTokens): ReactNode {
  switch (cardKey) {
    case "product-rating-badge":
      return <RatingBadgeThumbnailPreview tokens={tokens} />;
    case "collection-rating-badge":
      return <CollectionBadgeThumbnailPreview tokens={tokens} />;
    case "review-carousel":
      return <CarouselThumbnailPreview tokens={tokens} />;
    case "video-reviews-carousel":
      return <VideoCarouselThumbnailPreview tokens={tokens} />;
    case "store-reviews":
      return <StoreReviewsThumbnailPreview tokens={tokens} />;
    case "floating-reviews":
      return <FloatingReviewsThumbnailPreview tokens={tokens} />;
    case "trust-badge":
      return <TrustBadgeThumbnailPreview tokens={tokens} />;
    case "ai-review-summary":
      return <AiSummaryThumbnailPreview tokens={tokens} />;
    case "store-ai-summary":
      return <StoreAiSummaryThumbnailPreview tokens={tokens} />;
    default:
      return null;
  }
}

const PREVIEW_STAGE_CLASS: Record<NonNullable<WidgetCardDef["previewContext"]>, string> = {
  light: styles.previewStageLight,
  neutral: styles.previewStageNeutral,
  dark: styles.previewStageDark,
  product: styles.previewStageProduct,
};

// The consistent preview area every card shares: same height, same radius, same inset — with
// only the backdrop varying by context, which is what gives the gallery variety without
// breaking it into ten unrelated compositions.
function WidgetPreviewStage({
  card,
  children,
  scaled = false,
}: {
  card: WidgetCardDef;
  children: ReactNode;
  scaled?: boolean;
}) {
  const stageClass = PREVIEW_STAGE_CLASS[card.previewContext ?? "neutral"];

  return (
    <div className={`${styles.previewStage} ${stageClass}`} aria-hidden="true">
      {scaled ? <div className={styles.previewStageScale}>{children}</div> : children}
    </div>
  );
}

function InstallStateBadge({ status }: { status: WidgetInstallStatus }) {
  if (status.state === "installed") {
    return <span className={styles.installStateInstalled}>Installed</span>;
  }
  if (status.state === "not-installed") {
    return <span className={styles.installStateNotInstalled}>Not Installed</span>;
  }
  return <span className={styles.installBadge}>Available</span>;
}

function InstallStateAction({ status, addToThemeHref }: { status: WidgetInstallStatus; addToThemeHref: string }) {
  if (status.state === "installed") {
    return (
      <span className={styles.installedIndicator}>
        <span aria-hidden="true">✓</span> Installed
      </span>
    );
  }
  if (status.state === "not-installed") {
    return (
      <a className={styles.themeEditorLink} href={addToThemeHref} target="_top">
        Add to Theme
      </a>
    );
  }
  // Unknown must never claim "Add to Theme" — it may already be installed. "Open Theme
  // Editor" is neutral either way.
  return (
    <a className={styles.themeEditorLink} href={addToThemeHref} target="_top">
      Open Theme Editor
    </a>
  );
}

/**
 * One route, two renderings, chosen per store by the redesign flag.
 *
 * The loader, the action and the widget catalog are all shared — the catalog deliberately so,
 * from components/widgets/widgetCatalog.shared.ts, so the two screens cannot offer different
 * widgets or different Pro gating.
 */
export default function WidgetsPage() {
  // Both hooks run on every render, whichever branch is taken.
  const data = useLoaderData<typeof loader>();
  const redesign = useRedesignEnabled();

  return redesign ? <WidgetsScreen data={data as never} /> : <LegacyWidgetsPage />;
}

function LegacyWidgetsPage() {
  const { widgets, error, canUseMultipleWidgetThemes, canUseVideoReviewsCarousel, proPlan, appearanceTokens, installStatus, apiKey } =
    useLoaderData<typeof loader>();
  const location = useLocation();
  // App Bridge admin link (target="_top"), not the add-to-theme route: fetched as client-side
  // data, that route's top-level redirect surfaced as "401 Unauthorized" inside the admin.
  const addToThemeHref = (blockHandle: string) => themeEditorHref(blockHandle, apiKey) ?? "shopify://admin/themes";
  const fetcher = useFetcher<ActionData>();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const isLoading = navigation.state !== "idle";
  const isMutating = fetcher.state !== "idle";

  const [view, setView] = useState<PageView>("gallery");
  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [optimisticDeletedIds, setOptimisticDeletedIds] = useState<Record<string, true>>({});
  const [toastState, setToastState] = useState<{ content: string; error?: boolean } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const effectiveWidgets = useMemo(
    () => widgets.filter((widget) => !optimisticDeletedIds[widget.id]),
    [widgets, optimisticDeletedIds],
  );

  const reviewsWidget = useMemo(
    () => effectiveWidgets.find((widget) => widget.type === REVIEWS_WIDGET_TYPE) ?? null,
    [effectiveWidgets],
  );

  const [draftName, setDraftName] = useState(reviewsWidget?.name ?? getDefaultWidgetSettings(REVIEWS_WIDGET_TYPE).widgetName);
  const [draftSettings, setDraftSettings] = useState<WidgetSettings>(
    reviewsWidget?.settings ?? getDefaultWidgetSettings(REVIEWS_WIDGET_TYPE),
  );
  const [baselineSettings, setBaselineSettings] = useState<WidgetSettings>(
    reviewsWidget?.settings ?? getDefaultWidgetSettings(REVIEWS_WIDGET_TYPE),
  );
  const [baselineName, setBaselineName] = useState(
    reviewsWidget?.name ?? getDefaultWidgetSettings(REVIEWS_WIDGET_TYPE).widgetName,
  );

  useEffect(() => {
    if (reviewsWidget) {
      setDraftName(reviewsWidget.name);
      setBaselineName(reviewsWidget.name);
      setDraftSettings(reviewsWidget.settings);
      setBaselineSettings(reviewsWidget.settings);
    }
    // Deliberately keyed on id/updatedAt, not the whole reviewsWidget object — a loader
    // revalidation gives it a new object identity on every render even when nothing about the
    // saved widget actually changed, which would otherwise reset the merchant's in-progress
    // draft edits on every unrelated re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewsWidget?.id, reviewsWidget?.updatedAt]);

  useEffect(() => {
    if (!fetcher.data) {
      return;
    }

    if (!fetcher.data.ok) {
      setActionError(fetcher.data.error || "Widget action failed.");
      setToastState({ content: fetcher.data.error || "Widget action failed.", error: true });
      setOptimisticDeletedIds({});
      return;
    }

    setActionError(null);
    setToastState({ content: fetcher.data.message || "Widget updated." });
    setOptimisticDeletedIds({});
    revalidator.revalidate();
  }, [fetcher.data, revalidator]);

  const hasUnsavedChanges = useMemo(
    () => draftName !== baselineName || JSON.stringify(draftSettings) !== JSON.stringify(baselineSettings),
    [baselineName, baselineSettings, draftName, draftSettings],
  );

  const submitAction = (payload: Record<string, string>) => {
    const formData = new FormData();
    Object.entries(payload).forEach(([key, value]) => formData.append(key, value));
    fetcher.submit(formData, { method: "post" });
  };

  const updateSetting = <K extends keyof WidgetSettings>(key: K, value: WidgetSettings[K]) => {
    setDraftSettings((current) => ({ ...current, [key]: value }));
  };

  const handleSave = () => {
    submitAction({
      _intent: "save",
      widgetId: reviewsWidget?.id ?? "",
      widgetName: draftName,
      type: REVIEWS_WIDGET_TYPE,
      settings: JSON.stringify({ ...draftSettings, widgetName: draftName }),
    });
    setBaselineName(draftName);
    setBaselineSettings({ ...draftSettings, widgetName: draftName });
  };

  const handleDiscard = () => {
    setDraftName(baselineName);
    setDraftSettings(baselineSettings);
  };

  const handleDuplicate = () => {
    if (!reviewsWidget) {
      setToastState({ content: "Save this widget before duplicating it.", error: true });
      return;
    }
    submitAction({ _intent: "duplicate", widgetId: reviewsWidget.id });
  };

  const handleDelete = () => {
    if (!reviewsWidget) {
      const defaults = getDefaultWidgetSettings(REVIEWS_WIDGET_TYPE);
      setDraftName(defaults.widgetName);
      setDraftSettings(defaults);
      setBaselineName(defaults.widgetName);
      setBaselineSettings(defaults);
      return;
    }
    setOptimisticDeletedIds((current) => ({ ...current, [reviewsWidget.id]: true }));
    submitAction({ _intent: "delete", widgetId: reviewsWidget.id });
  };

  const handleReset = () => {
    const defaults = getDefaultWidgetSettings(REVIEWS_WIDGET_TYPE);
    setDraftSettings(defaults);
    setBaselineSettings(defaults);
    if (reviewsWidget) {
      submitAction({ _intent: "reset", widgetId: reviewsWidget.id });
    } else {
      setToastState({ content: "Draft reset to defaults." });
    }
  };

  return (
    <>
      <Container as="main">
        <div className={`${shellStyles.page} ${shellStyles.reveal}`}>
          <header className={`${shellStyles.header} ${styles.header}`}>
            <div className={shellStyles.headerContent}>
              <SettingsBreadcrumb current="Widgets" />
              <h1 className={shellStyles.title}>Widgets</h1>
              <p className={shellStyles.subtitle}>
                Customize how reviews present across your storefront.
              </p>
            </div>
            {view === "customize" ? (
              <button type="button" className={styles.backLink} onClick={() => setView("gallery")}>
                ← Back to Widgets
              </button>
            ) : null}
          </header>

          {error ? (
            <div className={styles.errorState} role="alert">
              <h2 className={styles.errorStateTitle}>Unable to load widgets</h2>
              <p className={styles.errorStateText}>{error}</p>
            </div>
          ) : actionError ? (
            <p className={styles.feedbackError}>{actionError}</p>
          ) : null}

          {isLoading && !widgets.length ? (
            <div className={styles.skeletonGrid} aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className={styles.skeletonCard} />
              ))}
            </div>
          ) : view === "gallery" ? (
            <div className={styles.cardGrid}>
              {WIDGET_CARDS.map((card, cardIndex) => {
                if (card.status === "theme-editor") {
                  const status = installStatus[card.key as WidgetInstallKey] ?? UNKNOWN_INSTALL_STATUS;
                  // Pro-only and this store isn't entitled. The card stays visible and
                  // previewable so the feature is discoverable, but the add-to-theme action is
                  // replaced by an upgrade link — adding the block anyway would render nothing,
                  // because the entitlement is enforced in api.reviews.video-carousel.tsx.
                  const proLocked = card.requiresPro === true && !canUseVideoReviewsCarousel;
                  // Detected live against this store's own storefront (see
                  // widgetInstallDetection.server.ts) — for installed/not-installed the meta
                  // label states the fact plainly; for unknown it surfaces the actual reason
                  // detection couldn't tell, rather than a generic action nudge that would read
                  // as a status claim either way.
                  const metaLabel = proLocked
                    ? `Included in ${proPlan.name} — ${formatPlanPrice(proPlan)}. Your settings and reviews are kept if you upgrade later.`
                    : card.installDetectable === false
                      ? `Block: ${card.blockName} — add or manage it in your Theme Editor.`
                      : status.state === "installed"
                        ? `Block: ${card.blockName} — detected live on your storefront.`
                        : status.state === "not-installed"
                          ? `Block: ${card.blockName} — not yet added to your theme.`
                          : status.state === "blocked"
                            ? status.reason ??
                              "Your storefront can't be read, so this can't be checked automatically."
                            : status.reason ?? "Install state can't be determined automatically.";

                  return (
                    <div
                      key={card.key}
                      className={`${styles.widgetCard} ${shellStyles.reveal}`}
                      style={revealStyle(cardIndex)}
                    >
                      <WidgetPreviewStage card={card}>{renderWidgetPreview(card.key, appearanceTokens)}</WidgetPreviewStage>
                      <div className={styles.widgetCardBody}>
                        <div className={styles.widgetCardHeader}>
                          <h2 className={styles.widgetCardTitle}>
                            {card.title}
                            {/* Only while the store actually lacks the entitlement. Showing it to a
                                merchant who is already on Pro reads as "locked" and had them asking
                                why they couldn't access a widget they could in fact open. */}
                            {proLocked ? <span className={styles.widgetProTag}>{proPlan.name}</span> : null}
                          </h2>
                          {proLocked || card.installDetectable === false ? null : <InstallStateBadge status={status} />}
                        </div>
                        <p className={styles.widgetCardDescription}>{card.description}</p>
                        <span className={styles.widgetCardMetaLabel}>{metaLabel}</span>
                      </div>
                      <div className={styles.widgetCardActions}>
                        {proLocked ? (
                          <a className={styles.widgetUpgradeAction} href="/app/billing">
                            Upgrade to {proPlan.name}
                          </a>
                        ) : (
                          <>
                            {/* The Review Carousel is the one theme-editor block with its own
                                customization screen in this dashboard. Everything else is still
                                configured in the Theme Editor, so it gets the install action
                                alone rather than a Customize button that would go nowhere. */}
                            {inAppEditorHref(card.key, location.search) ? (
                              <a className={styles.widgetCustomizeAction} href={inAppEditorHref(card.key, location.search) ?? undefined}>
                                Customize
                              </a>
                            ) : null}
                            <InstallStateAction
                              status={card.installDetectable === false ? UNKNOWN_INSTALL_STATUS : status}
                              addToThemeHref={addToThemeHref(card.blockHandle!)}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  );
                }

                const reviewsInstallStatus = installStatus["product-reviews-widget"] ?? UNKNOWN_INSTALL_STATUS;
                // Enabled/Disabled (header pill) is this widget's own DB-backed on/off
                // setting — a different axis from whether the block has been added to the
                // theme at all. Both are real, so both are shown, in two different places, so
                // neither reads as a restatement of the other (see this card's previous
                // "no separate Available pill" fix for why that distinction matters here).
                const reviewsMetaLabel =
                  reviewsInstallStatus.state === "installed"
                    ? `Block: ${card.blockName} — detected live on your storefront.`
                    : reviewsInstallStatus.state === "not-installed"
                      ? `Block: ${card.blockName} — not yet added to your theme.`
                      : `Block: ${card.blockName}. ${reviewsInstallStatus.reason ?? "Install state can't be determined automatically."}`;

                return (
                  <div
                    key={card.key}
                    className={`${styles.widgetCard} ${styles.widgetCardFeatured} ${shellStyles.reveal}`}
                    style={revealStyle(cardIndex)}
                  >
                    <WidgetPreviewStage card={card} scaled>
                      <WidgetPreview tokens={appearanceTokens} settings={{ ...draftSettings, widgetName: draftName }} />
                    </WidgetPreviewStage>
                    <div className={styles.widgetCardBody}>
                      <div className={styles.widgetCardHeader}>
                        <div className={styles.widgetCardTitleGroup}>
                          <h2 className={styles.widgetCardTitle}>{card.title}</h2>
                          <span className={styles.widgetCardFeaturedTag}>Core widget</span>
                        </div>
                        <span className={draftSettings.enabled ? styles.statusEnabled : styles.statusDisabled}>
                          {draftSettings.enabled ? "Enabled" : "Disabled"}
                        </span>
                      </div>
                      <p className={styles.widgetCardDescription}>{card.description}</p>
                      <span className={styles.widgetCardMetaLabel}>{reviewsMetaLabel}</span>
                    </div>
                    <div className={styles.widgetCardActions}>
                      <Popover
                        active={quickEditOpen}
                        onClose={() => setQuickEditOpen(false)}
                        activator={
                          <Button type="button" onClick={() => setQuickEditOpen((open) => !open)} disabled={isMutating}>
                            Quick Edit
                          </Button>
                        }
                      >
                        <div className={styles.quickEditPopover}>
                          <Checkbox label="Enable widget" checked={draftSettings.enabled} onChange={(value) => updateSetting("enabled", value)} />
                          <Checkbox label="Show verified buyer badge" checked={draftSettings.showVerifiedBadge} onChange={(value) => updateSetting("showVerifiedBadge", value)} />
                          <Button
                            type="button"
                            variant="primary"
                            onClick={() => {
                              handleSave();
                              setQuickEditOpen(false);
                            }}
                            disabled={!hasUnsavedChanges || isMutating}
                          >
                            Save
                          </Button>
                        </div>
                      </Popover>
                      {/* The Product Reviews editor (app.widgets_.product-reviews.tsx) is where the
                          block's display settings live; the original builder below stays available. */}
                      <a className={styles.widgetCustomizeAction} href={inAppEditorHref(card.key, location.search) ?? undefined}>
                        Customize
                      </a>
                      <Button type="button" variant="secondary" onClick={() => setView("customize")}>
                        Classic builder
                      </Button>
                      <InstallStateAction status={reviewsInstallStatus} addToThemeHref={addToThemeHref(card.blockHandle!)} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={styles.inspectorLayout}>
              <div className={styles.inspectorPreviewColumn}>
                <div className={styles.inspectorPreviewCard}>
                  <div className={styles.inspectorPreviewHeader}>
                    <div>
                      <p className={styles.detailEyebrow}>Live preview</p>
                      <h2 className={styles.inspectorTitle}>{draftName}</h2>
                    </div>
                    <span className={draftSettings.enabled ? styles.statusEnabled : styles.statusDisabled}>
                      {draftSettings.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <ProductReviewsLivePreview settings={draftSettings} tokens={appearanceTokens} />
                  <p className={styles.previewNote}>
                    Colors, typography, and spacing come from{" "}
                    <a href={`/app/appearance${location.search}`}>Brand Studio</a>.
                  </p>
                  {/* Precedence, stated: star_rating.liquid emits a Theme Editor value only when it
                      differs from the block default, and such a value wins over these settings. */}
                  <p className={styles.previewNote}>
                    These settings apply to every Product Reviews block. A setting you change on a
                    block in Shopify&apos;s theme editor (layout, reviews per page, colours, sizes,
                    what to show) takes priority for that block.{" "}
                    <a href={themeEditorHref("star_rating", apiKey) ?? "shopify://admin/themes"} target="_top">Open the theme editor</a>
                  </p>
                </div>

                <div className={styles.inspectorActionsBar}>
                  <div className={styles.inspectorActionsPrimary}>
                    <Button variant="primary" onClick={handleSave} disabled={!hasUnsavedChanges || isMutating}>
                      Save
                    </Button>
                    <Button variant="secondary" onClick={handleDiscard} disabled={!hasUnsavedChanges || isMutating}>
                      Discard Changes
                    </Button>
                  </div>
                  <Popover
                    active={actionsMenuOpen}
                    onClose={() => setActionsMenuOpen(false)}
                    activator={
                      <Button
                        type="button"
                        variant="secondary"
                        className={styles.actionsMenuButton}
                        onClick={() => setActionsMenuOpen((open) => !open)}
                        disabled={isMutating}
                        aria-label="Widget actions"
                        aria-haspopup="menu"
                        aria-expanded={actionsMenuOpen}
                      >
                        <span aria-hidden="true">&#8226;&#8226;&#8226;</span>
                        <span>Actions</span>
                      </Button>
                    }
                  >
                    <ActionList
                      sections={[
                        {
                          items: [
                            { content: "Duplicate", onAction: () => { setActionsMenuOpen(false); handleDuplicate(); } },
                            { content: "Reset to Default", onAction: () => { setActionsMenuOpen(false); handleReset(); } },
                          ],
                        },
                        {
                          items: [
                            {
                              content: "Delete",
                              destructive: true,
                              onAction: () => {
                                setActionsMenuOpen(false);
                                handleDelete();
                              },
                            },
                          ],
                        },
                      ]}
                    />
                  </Popover>
                </div>
              </div>

              <div className={styles.inspectorSettingsColumn}>
                <InspectorSection title="Name">
                  <input
                    className={styles.textInput}
                    type="text"
                    aria-label="Widget name"
                    value={draftName}
                    onChange={(event) => setDraftName(event.target.value)}
                  />
                </InspectorSection>

                <div className={styles.inspectorDivider} />

                <InspectorSection title="Content">
                  <p className={styles.inspectorGroupLabel}>Trust signals</p>
                  <div className={styles.checkboxStack}>
                    <Checkbox label="Show verified buyer badge" checked={draftSettings.showVerifiedBadge} onChange={(value) => updateSetting("showVerifiedBadge", value)} />
                  </div>

                  <p className={styles.inspectorGroupLabel}>Review details</p>
                  <div className={styles.checkboxStack}>
                    <Checkbox label="Show reviewer name" checked={draftSettings.showReviewerName} onChange={(value) => updateSetting("showReviewerName", value)} />
                    <Checkbox label="Show review date" checked={draftSettings.showDate} onChange={(value) => updateSetting("showDate", value)} />
                  </div>

                  <p className={styles.inspectorGroupLabel}>Actions</p>
                  <div className={styles.checkboxStack}>
                    <Checkbox label="Show Write a Review button" checked={draftSettings.showWriteReviewButton} onChange={(value) => updateSetting("showWriteReviewButton", value)} />
                    <Checkbox label="Show Load More button" checked={draftSettings.showLoadMoreButton} onChange={(value) => updateSetting("showLoadMoreButton", value)} />
                  </div>
                </InspectorSection>

                <div className={styles.inspectorDivider} />

                <InspectorSection title="Layout">
                  <p className={styles.inspectorText}>
                    Choose List, Grid, or Carousel directly in the block&apos;s settings in the Shopify Theme Editor.
                  </p>
                  {canUseMultipleWidgetThemes ? (
                    <p className={styles.planNoteIncluded}>✓ Grid and Carousel are available on your plan.</p>
                  ) : (
                    <div className={styles.reservedRow}>
                      <span className={styles.reservedRowLabel}>Grid &amp; Carousel layouts</span>
                      <span className={styles.comingSoonPill}>Pro</span>
                    </div>
                  )}
                </InspectorSection>
              </div>
            </div>
          )}
        </div>
      </Container>
      <Frame>
        {toastState ? <Toast content={toastState.content} error={toastState.error} onDismiss={() => setToastState(null)} /> : null}
      </Frame>
    </>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}
