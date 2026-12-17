import { StrictMode, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { AppProvider as PolarisAppProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";

import "@shopify/polaris/build/esm/styles.css";
import "../../app/styles/design-system.css";

import DashboardPage from "../../app/routes/app._index";
import EntryPage from "../../app/routes/_index/route";
import ReviewsPage from "../../app/routes/app.reviews";
import QuestionsPage from "../../app/routes/app.questions";
import AppearancePage from "../../app/routes/app.appearance";
import EmailStudioPage from "../../app/routes/app.email-studio";
import CouponsPage from "../../app/routes/app.settings.coupons";
import SettingsRequestsPage from "../../app/routes/app.settings.requests";
import SettingsModerationPage from "../../app/routes/app.settings.moderation";
import SettingsSeoPage from "../../app/routes/app.settings.seo";
import SettingsTrustPage from "../../app/routes/app.settings.trust";
import WidgetsPage from "../../app/routes/app.widgets";
import AnalyticsPage from "../../app/routes/app.analytics";
import SettingsIndexPage from "../../app/routes/app.settings._index";
import RequestsPage from "../../app/routes/app.requests";
import BillingPage from "../../app/routes/app.billing";
import ProductsPage from "../../app/routes/app.products";
import SettingsImportPage from "../../app/routes/app.settings.import";
import SettingsProductGroupsPage from "../../app/routes/app.settings.productGroups";
import SettingsRewardsPage from "../../app/routes/app.settings.rewards";
import SettingsReferralsPage from "../../app/routes/app.settings.referrals";
import NewReviewPage from "../../app/routes/app.reviews_.new";
import EditReviewPage from "../../app/routes/app.reviews_.$id.edit";
import ProductDetailPage from "../../app/routes/app.products_.$id";
import {
  appearanceLoaderData,
  dashboardLoaderData,
  couponsLoaderData,
  settingsRequestsLoaderData,
  settingsModerationLoaderData,
  settingsSeoLoaderData,
  settingsTrustLoaderData,
  widgetsLoaderData,
  analyticsLoaderData,
  settingsIndexLoaderData,
  requestsLoaderData,
  requestOrdersResponse,
  billingLoaderData,
  productsLoaderData,
  settingsImportLoaderData,
  settingsProductGroupsLoaderData,
  settingsRewardsLoaderData,
  settingsReferralsLoaderData,
  emailStudioLoaderData,
  importDetection,
  emailPreviewHtml,
  importRunResult,
  importVerificationProgress,
  reviewsLoaderData,
  questionsLoaderData,
  newReviewLoaderData,
  editReviewLoaderData,
  productDetailLoaderData,
  productReviewsEditorData,
} from "./fixtures";

// Each screen is mounted through a memory router whose loader returns the fixture, which is
// exactly how the real route receives its data — so useLoaderData, useSearchParams and
// useNavigation all behave normally.
import CarouselCustomizePage from "../../app/routes/app.widgets_.carousel";
import ProductReviewsPage from "../../app/routes/app.widgets_.product-reviews";
import DesignFoundations from "./DesignFoundations";
import { DEFAULT_CAROUSEL_SETTINGS, applyCarouselPreset } from "../../app/services/carouselSettings.shared";

/** The loader shape app.widgets.carousel.tsx returns. Sample reviews cover the awkward cases:
 *  text-only, one image, several images plus video, a long body and a low rating. */
function carouselLoaderData(presetId?: string) {
  return {
    settings: presetId ? applyCarouselPreset(DEFAULT_CAROUSEL_SETTINGS, presetId) : DEFAULT_CAROUSEL_SETTINGS,
    usingSampleData: true,
    reviews: [
      { id: "p1", title: "Exactly what I hoped for", body: "Arrived two days early and the finish is lovely — photos genuinely do not do it justice. I have already ordered a second one for my sister's birthday next month.", rating: 5, reviewerName: "Amelia R.", date: "9 Nov 2026", productName: "Brown Ceramic Plate", verified: true, images: ["/preview-media/one.svg"], hasVideo: false },
      { id: "p2", title: "Good, with one caveat", body: "Comfortable and well made. The sizing runs a little small, so size up if you are between sizes.", rating: 4, reviewerName: "Jonas P.", date: "4 Nov 2026", productName: "Glacier Merino Hoodie", verified: true, images: [], hasVideo: false },
      { id: "p3", title: "Beautiful set", body: "Bought these for a dinner party and they were the thing everyone commented on. The glaze has a depth to it that is hard to photograph, though I have tried. Washing has not dulled them at all after a month of regular use.", rating: 5, reviewerName: "Priya N.", date: "20 Oct 2026", productName: "Atlas Linen Bedding Set", verified: true, images: ["/preview-media/two.svg", "/preview-media/three.svg"], hasVideo: true },
      // A video with no photo and no thumbnail — the review shape that drew a broken image in
      // the real admin, because the preview used the first PHOTO's URL for the video.
      { id: "p5", title: "Video only", body: "Short clip of it in use.", rating: 5, reviewerName: "Video QA Tester", date: "21 Aug 2026", productName: "Brown Ceramic Plate", verified: true, images: [], hasVideo: true, videoUrl: "/preview-media/clip.mp4", videoThumbnail: null },
      { id: "p4", title: "Not quite for me", body: "Quality is fine but the colour is noticeably warmer than it looks on screen.", rating: 3, reviewerName: "Dana K.", date: "8 Oct 2026", productName: "Cirrus Ambient Lamp", verified: false, images: ["/preview-media/three.svg"], hasVideo: false },
    ],
  };
}

const SCREENS: Record<
  string,
  {
    label: string;
    path: string;
    element: ReactElement;
    data: unknown;
    redesign?: boolean;
    /** Milliseconds to hold the loader open, so a loading state can be looked at and tested. */
    loaderDelayMs?: number;
    /**
     * A query string the screen starts at, for screens whose state comes from the URL.
     *
     * Separate from `path` because a route's `path` is a pathname — a "?" in it matches
     * nothing, and the screen silently renders as a 404 instead.
     */
    query?: string;
  }
> = {
  // Not a product screen: the tokens, shared components and widget artwork on one sheet.
  foundations: {
    label: "Design foundations",
    path: "/app/design-foundations",
    element: <DesignFoundations />,
    data: {},
  },
  // The public sign-in page at app.imagyn.co — not an embedded screen, but the same harness is
  // the only way to look at it without a Shopify session or a database.
  entry: { label: "Public entry page", path: "/entry", element: <EntryPage />, data: { showForm: true } },
  dashboard: { label: "Dashboard", path: "/app", element: <DashboardPage />, data: dashboardLoaderData() },
  "carousel-customize": {
    label: "Widgets → Review Carousel → Customize",
    path: "/app/widgets/carousel",
    element: <CarouselCustomizePage />,
    data: carouselLoaderData(),
  },
  "carousel-customize-editorial": {
    label: "Carousel Customize — Editorial preset",
    path: "/app/widgets/carousel",
    element: <CarouselCustomizePage />,
    data: carouselLoaderData("editorial"),
  },
  "widgets-product-reviews": {
    label: "Widgets › Product Reviews editor",
    path: "/app/widgets/product-reviews",
    element: <ProductReviewsPage />,
    data: productReviewsEditorData(),
  },
  "widgets-product-reviews-free": {
    label: "Widgets › Product Reviews editor — Free, no reviews yet",
    path: "/app/widgets/product-reviews",
    element: <ProductReviewsPage />,
    data: productReviewsEditorData({ free: true, withReviews: false }),
  },
  "carousel-customize-next": {
    label: "Widgets › Review Carousel — redesign",
    path: "/app/widgets/carousel",
    element: <CarouselCustomizePage />,
    data: carouselLoaderData(),
    redesign: true,
  },
  "carousel-customize-next-compact": {
    label: "Widgets › Review Carousel — redesign, Compact preset",
    path: "/app/widgets/carousel",
    element: <CarouselCustomizePage />,
    data: carouselLoaderData("compact"),
    redesign: true,
  },
  "dashboard-next": {
    label: "Dashboard — redesign",
    path: "/app",
    element: <DashboardPage />,
    data: dashboardLoaderData(),
    redesign: true,
  },
  "dashboard-next-fresh": {
    label: "Dashboard — redesign, fresh install",
    path: "/app",
    element: <DashboardPage />,
    data: dashboardLoaderData({ fresh: true }),
    redesign: true,
  },
  "dashboard-next-unpublished": {
    label: "Dashboard — redesign, nothing published yet",
    path: "/app",
    element: <DashboardPage />,
    data: dashboardLoaderData({ unpublished: true }),
    redesign: true,
  },
  "dashboard-fresh": {
    label: "Dashboard — fresh install",
    path: "/app",
    element: <DashboardPage />,
    data: dashboardLoaderData({ fresh: true }),
  },
  reviews: { label: "Review management", path: "/app/reviews", element: <ReviewsPage />, data: reviewsLoaderData() },
  "reviews-empty": {
    label: "Review management — empty",
    path: "/app/reviews",
    element: <ReviewsPage />,
    data: reviewsLoaderData({ empty: true }),
  },
  // The Stage 2 rebuild, reached through the route's own flag dispatch.
  "reviews-next-pending-embedded": {
    label: "Reviews — redesign, Pending, with Shopify's embedded parameters",
    path: "/app/reviews",
    element: <ReviewsPage />,
    data: reviewsLoaderData(),
    redesign: true,
    // The real admin's URL shape: the screen's own filter alongside Shopify's parameters.
    query: "?status=PENDING&embedded=1&host=aG9zdA&shop=verveonline.myshopify.com",
  },
  "reviews-next": {
    label: "Reviews workspace — redesign",
    path: "/app/reviews",
    element: <ReviewsPage />,
    data: reviewsLoaderData(),
    redesign: true,
  },
  // Holds the loader open long enough to see and test the skeleton. The delay applies to
  // every navigation within the screen, which is what a filter change triggers.
  "reviews-next-slow": {
    label: "Reviews workspace — redesign, loading",
    path: "/app/reviews",
    element: <ReviewsPage />,
    data: reviewsLoaderData(),
    redesign: true,
    loaderDelayMs: 1500,
  },
  "reviews-next-error": {
    label: "Reviews workspace — redesign, load failed",
    path: "/app/reviews",
    element: <ReviewsPage />,
    data: reviewsLoaderData({ error: true }),
    redesign: true,
  },
  "reviews-next-empty": {
    label: "Reviews workspace — redesign, empty",
    path: "/app/reviews",
    element: <ReviewsPage />,
    data: reviewsLoaderData({ empty: true }),
    redesign: true,
  },
  appearance: {
    label: "Brand Studio — fresh install",
    path: "/app/appearance",
    element: <AppearancePage />,
    data: appearanceLoaderData(),
  },
  "appearance-next": {
    label: "Brand & appearance — redesign",
    path: "/app/appearance",
    element: <AppearancePage />,
    data: appearanceLoaderData({ fresh: false }),
    redesign: true,
  },
  "appearance-next-free": {
    label: "Brand & appearance — redesign, Free plan",
    path: "/app/appearance",
    element: <AppearancePage />,
    data: appearanceLoaderData({ pro: false }),
    redesign: true,
  },
  "appearance-free": {
    label: "Brand Studio — Free plan",
    path: "/app/appearance",
    element: <AppearancePage />,
    data: appearanceLoaderData({ pro: false }),
  },
  "email-studio": {
    label: "Email Studio — defaults",
    path: "/app/email-studio",
    element: <EmailStudioPage />,
    data: emailStudioLoaderData(),
  },
  "email-studio-next": {
    label: "Email Studio — redesign",
    path: "/app/email-studio",
    element: <EmailStudioPage />,
    data: emailStudioLoaderData(),
    redesign: true,
  },
  "email-studio-next-free-reminder": {
    label: "Email Studio — redesign, Free plan, a reminder",
    path: "/app/email-studio",
    element: <EmailStudioPage />,
    data: emailStudioLoaderData({ pro: false, type: "reminder_1" }),
    redesign: true,
  },
  "email-studio-free": {
    label: "Email Studio — Free plan",
    path: "/app/email-studio",
    element: <EmailStudioPage />,
    data: emailStudioLoaderData({ pro: false }),
  },
  coupons: {
    label: "Settings › Coupons",
    path: "/app/settings/coupons",
    element: <CouponsPage />,
    data: couponsLoaderData(),
  },
  "coupons-empty": {
    label: "Settings › Coupons — empty",
    path: "/app/settings/coupons",
    element: <CouponsPage />,
    data: couponsLoaderData({ empty: true }),
  },
  "settings-requests": {
    label: "Settings › Review requests",
    path: "/app/settings/requests",
    element: <SettingsRequestsPage />,
    data: settingsRequestsLoaderData(),
  },
  "settings-requests-free": {
    label: "Settings › Review requests — Free plan",
    path: "/app/settings/requests",
    element: <SettingsRequestsPage />,
    data: settingsRequestsLoaderData({ pro: false }),
  },
  "settings-moderation": {
    label: "Settings › Moderation",
    path: "/app/settings/moderation",
    element: <SettingsModerationPage />,
    data: settingsModerationLoaderData(),
  },
  "settings-seo-next": {
    label: "Settings › Google, SEO & AI — redesign",
    path: "/app/settings/seo",
    element: <SettingsSeoPage />,
    data: settingsSeoLoaderData(),
    redesign: true,
  },
  "settings-seo-next-free": {
    label: "Settings › Google, SEO & AI — redesign, Free plan",
    path: "/app/settings/seo",
    element: <SettingsSeoPage />,
    data: settingsSeoLoaderData({ pro: false }),
    redesign: true,
  },
  "settings-seo-next-feed-off": {
    label: "Settings › Google, SEO & AI — redesign, feed off",
    path: "/app/settings/seo",
    element: <SettingsSeoPage />,
    data: settingsSeoLoaderData({ feedOff: true }),
    redesign: true,
  },
  "settings-coupons-next": {
    label: "Settings › Coupons — redesign",
    path: "/app/settings/coupons",
    element: <CouponsPage />,
    data: couponsLoaderData(),
    redesign: true,
  },
  "settings-coupons-next-empty": {
    label: "Settings › Coupons — redesign, none yet",
    path: "/app/settings/coupons",
    element: <CouponsPage />,
    data: couponsLoaderData({ empty: true }),
    redesign: true,
  },
  "settings-product-groups-next": {
    label: "Settings › Product groups — redesign",
    path: "/app/settings/productGroups",
    element: <SettingsProductGroupsPage />,
    data: settingsProductGroupsLoaderData(),
    redesign: true,
  },
  "settings-product-groups-next-empty": {
    label: "Settings › Product groups — redesign, none yet",
    path: "/app/settings/productGroups",
    element: <SettingsProductGroupsPage />,
    data: settingsProductGroupsLoaderData({ empty: true }),
    redesign: true,
  },
  "settings-referrals-next": {
    label: "Settings › Referrals — redesign",
    path: "/app/settings/referrals",
    element: <SettingsReferralsPage />,
    data: settingsReferralsLoaderData(),
    redesign: true,
  },
  "settings-referrals-next-empty": {
    label: "Settings › Referrals — redesign, nothing yet",
    path: "/app/settings/referrals",
    element: <SettingsReferralsPage />,
    data: settingsReferralsLoaderData({ empty: true }),
    redesign: true,
  },
  "settings-trust-next": {
    label: "Settings › Trust — redesign",
    path: "/app/settings/trust",
    element: <SettingsTrustPage />,
    data: settingsTrustLoaderData(),
    redesign: true,
  },
  "settings-rewards-next": {
    label: "Settings › Rewards — redesign",
    path: "/app/settings/rewards",
    element: <SettingsRewardsPage />,
    data: settingsRewardsLoaderData(),
    redesign: true,
  },
  "settings-rewards-next-off": {
    label: "Settings › Rewards — redesign, off",
    path: "/app/settings/rewards",
    element: <SettingsRewardsPage />,
    data: settingsRewardsLoaderData({ enabled: false, empty: true }),
    redesign: true,
  },
  "settings-requests-next": {
    label: "Settings › Request scheduling — redesign",
    path: "/app/settings/requests",
    element: <SettingsRequestsPage />,
    data: settingsRequestsLoaderData(),
    redesign: true,
  },
  "settings-requests-next-free": {
    label: "Settings › Request scheduling — redesign, Free plan",
    path: "/app/settings/requests",
    element: <SettingsRequestsPage />,
    data: settingsRequestsLoaderData({ pro: false }),
    redesign: true,
  },
  "settings-requests-next-off": {
    label: "Settings › Request scheduling — redesign, nothing automatic",
    path: "/app/settings/requests",
    element: <SettingsRequestsPage />,
    data: settingsRequestsLoaderData({ enabled: false }),
    redesign: true,
  },
  "settings-moderation-next": {
    label: "Settings › Moderation — redesign",
    path: "/app/settings/moderation",
    element: <SettingsModerationPage />,
    data: settingsModerationLoaderData(),
    redesign: true,
  },
  "settings-moderation-next-off": {
    label: "Settings › Moderation — redesign, rules off",
    path: "/app/settings/moderation",
    element: <SettingsModerationPage />,
    data: settingsModerationLoaderData({ enabled: false }),
    redesign: true,
  },
  "settings-seo": {
    label: "Settings › SEO",
    path: "/app/settings/seo",
    element: <SettingsSeoPage />,
    data: settingsSeoLoaderData(),
  },
  "settings-trust": {
    label: "Settings › Trust",
    path: "/app/settings/trust",
    element: <SettingsTrustPage />,
    data: settingsTrustLoaderData(),
  },
  widgets: {
    label: "Widgets — fresh install",
    path: "/app/widgets",
    element: <WidgetsPage />,
    data: widgetsLoaderData(),
  },
  "widgets-next": {
    label: "Widgets — redesign",
    path: "/app/widgets",
    element: <WidgetsPage />,
    data: widgetsLoaderData({ fresh: false }),
    redesign: true,
  },
  "widgets-next-fresh": {
    label: "Widgets — redesign, nothing installed",
    path: "/app/widgets",
    element: <WidgetsPage />,
    data: widgetsLoaderData(),
    redesign: true,
  },
  "widgets-next-free": {
    label: "Widgets — redesign, Free plan",
    path: "/app/widgets",
    element: <WidgetsPage />,
    data: widgetsLoaderData({ fresh: false, pro: false }),
    redesign: true,
  },
  "widgets-existing": {
    label: "Widgets — existing merchant",
    path: "/app/widgets",
    element: <WidgetsPage />,
    data: widgetsLoaderData({ fresh: false }),
  },
  "widgets-free": {
    label: "Widgets — Free plan",
    path: "/app/widgets",
    element: <WidgetsPage />,
    data: widgetsLoaderData({ fresh: false, pro: false }),
  },
  analytics: {
    label: "Analytics",
    path: "/app/analytics",
    element: <AnalyticsPage />,
    data: analyticsLoaderData(),
  },
  "analytics-next": {
    label: "Analytics — redesign",
    path: "/app/analytics",
    element: <AnalyticsPage />,
    data: analyticsLoaderData(),
    redesign: true,
  },
  "analytics-next-empty": {
    label: "Analytics — redesign, no data yet",
    path: "/app/analytics",
    element: <AnalyticsPage />,
    data: analyticsLoaderData({ empty: true }),
    redesign: true,
  },
  "analytics-next-free": {
    label: "Analytics — redesign, Free plan",
    path: "/app/analytics",
    element: <AnalyticsPage />,
    data: analyticsLoaderData({ pro: false }),
    redesign: true,
  },
  "analytics-next-slow": {
    label: "Analytics — redesign, loading",
    path: "/app/analytics",
    element: <AnalyticsPage />,
    data: analyticsLoaderData(),
    redesign: true,
    loaderDelayMs: 1500,
  },
  "analytics-empty": {
    label: "Analytics — no data yet",
    path: "/app/analytics",
    element: <AnalyticsPage />,
    data: analyticsLoaderData({ empty: true }),
  },
  "analytics-free": {
    label: "Analytics — Free plan",
    path: "/app/analytics",
    element: <AnalyticsPage />,
    data: analyticsLoaderData({ pro: false }),
  },
  "settings-next": {
    label: "Settings — redesign",
    path: "/app/settings",
    element: <SettingsIndexPage />,
    data: settingsIndexLoaderData(),
    redesign: true,
  },
  "settings-next-free": {
    label: "Settings — redesign, Free plan",
    path: "/app/settings",
    element: <SettingsIndexPage />,
    data: settingsIndexLoaderData({ pro: false }),
    redesign: true,
  },
  "settings-index": {
    label: "Settings › overview",
    path: "/app/settings",
    element: <SettingsIndexPage />,
    data: settingsIndexLoaderData(),
  },
  "settings-rewards": {
    label: "Settings › Review rewards",
    path: "/app/settings/rewards",
    element: <SettingsRewardsPage />,
    data: settingsRewardsLoaderData(),
  },
  "settings-rewards-empty": {
    label: "Settings › Review rewards — nothing issued",
    path: "/app/settings/rewards",
    element: <SettingsRewardsPage />,
    data: settingsRewardsLoaderData({ empty: true, enabled: false }),
  },
  "settings-referrals": {
    label: "Settings › Referrals",
    path: "/app/settings/referrals",
    element: <SettingsReferralsPage />,
    data: settingsReferralsLoaderData(),
  },
  requests: {
    label: "Review requests",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData(),
  },
  "requests-next": {
    label: "Review requests — redesign",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData(),
    redesign: true,
  },
  "requests-next-empty": {
    label: "Review requests — redesign, empty",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData({ empty: true }),
    redesign: true,
  },
  "requests-next-error": {
    label: "Review requests — redesign, load failed",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData({ error: "Shopify did not answer in time." }),
    redesign: true,
  },
  "requests-next-filtered": {
    label: "Review requests — redesign, filtered by URL",
    path: "/app/requests",
    query: "?status=failed&dateFilter=next7",
    element: <RequestsPage />,
    data: { ...requestsLoaderData(), status: "failed", dateFilter: "next7" },
    redesign: true,
  },
  "requests-next-free": {
    label: "Review requests — redesign, Free plan",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData({ pro: false }),
    redesign: true,
  },
  "requests-next-slow": {
    label: "Review requests — redesign, loading",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData(),
    redesign: true,
    loaderDelayMs: 1500,
  },
  "requests-empty": {
    label: "Review requests — empty",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData({ empty: true }),
  },
  "requests-free": {
    label: "Review requests — Free plan",
    path: "/app/requests",
    element: <RequestsPage />,
    data: requestsLoaderData({ pro: false }),
  },
  billing: {
    label: "Billing — Starter",
    path: "/app/billing",
    element: <BillingPage />,
    data: billingLoaderData(),
  },
  "billing-trial": {
    label: "Billing — Pro trial",
    path: "/app/billing",
    element: <BillingPage />,
    data: billingLoaderData({ plan: "pro", trialing: true }),
  },
  products: {
    label: "Products",
    path: "/app/products",
    element: <ProductsPage />,
    data: productsLoaderData(),
  },
  "products-empty": {
    label: "Products — none synced",
    path: "/app/products",
    element: <ProductsPage />,
    data: productsLoaderData({ empty: true }),
  },
  "products-error": {
    label: "Products — load error",
    path: "/app/products",
    element: <ProductsPage />,
    data: productsLoaderData({ error: true }),
  },
  "products-next": {
    label: "Products — redesign",
    path: "/app/products",
    element: <ProductsPage />,
    data: productsLoaderData(),
    redesign: true,
  },
  "products-next-empty": {
    label: "Products — redesign, none synced",
    path: "/app/products",
    element: <ProductsPage />,
    data: productsLoaderData({ empty: true }),
    redesign: true,
  },
  "products-next-syncing": {
    label: "Products — redesign, sync running",
    path: "/app/products",
    element: <ProductsPage />,
    data: productsLoaderData({ syncing: true }),
    redesign: true,
  },
  "products-next-error": {
    label: "Products — redesign, load error",
    path: "/app/products",
    element: <ProductsPage />,
    data: productsLoaderData({ error: true }),
    redesign: true,
  },
  "settings-import-next": {
    label: "Settings › Import — redesign",
    path: "/app/settings/import",
    element: <SettingsImportPage />,
    data: settingsImportLoaderData(),
    redesign: true,
  },
  "settings-import-next-empty": {
    label: "Settings › Import — redesign, no past imports",
    path: "/app/settings/import",
    element: <SettingsImportPage />,
    data: settingsImportLoaderData({ empty: true }),
    redesign: true,
  },
  "settings-import": {
    label: "Settings › Import",
    path: "/app/settings/import",
    element: <SettingsImportPage />,
    data: settingsImportLoaderData(),
  },
  "settings-import-empty": {
    label: "Settings › Import — nothing imported",
    path: "/app/settings/import",
    element: <SettingsImportPage />,
    data: settingsImportLoaderData({ empty: true }),
  },
  "settings-groups": {
    label: "Settings › Product groups",
    path: "/app/settings/productGroups",
    element: <SettingsProductGroupsPage />,
    data: settingsProductGroupsLoaderData(),
  },
  questions: { label: "Customer questions", path: "/app/questions", element: <QuestionsPage />, data: questionsLoaderData() },
  // The redesign pilot, reached through the route's own flag dispatch rather than by mounting
  // the new component directly — so what the harness shows is what a flagged-on store gets.
  "questions-next": {
    label: "Customer questions — redesign",
    path: "/app/questions",
    element: <QuestionsPage />,
    data: questionsLoaderData(),
    redesign: true,
  },
  "questions-next-on": {
    label: "Customer questions — redesign, storefront questions on",
    path: "/app/questions",
    element: <QuestionsPage />,
    data: questionsLoaderData({ storefrontEnabled: true }),
    redesign: true,
  },
  "questions-next-empty": {
    label: "Customer questions — redesign, empty",
    path: "/app/questions",
    element: <QuestionsPage />,
    data: questionsLoaderData({ empty: true }),
    redesign: true,
  },
  "questions-empty": {
    label: "Customer questions — empty",
    path: "/app/questions",
    element: <QuestionsPage />,
    data: questionsLoaderData({ empty: true }),
  },

  // Reached by URL rather than by a nav item, which is exactly why these three went unrendered
  // until 2026-11-10 — a sweep driven by the sidebar never arrives at them.
  "review-new": {
    label: "Add a review manually",
    path: "/app/reviews/new",
    element: <NewReviewPage />,
    data: newReviewLoaderData(),
  },
  "review-edit": {
    label: "Edit a review",
    path: "/app/reviews/rev_1/edit",
    element: <EditReviewPage />,
    data: editReviewLoaderData(),
  },
  "review-edit-missing": {
    label: "Edit a review — not this store's",
    path: "/app/reviews/rev_other/edit",
    element: <EditReviewPage />,
    data: editReviewLoaderData({ found: false }),
  },
  "product-detail": {
    label: "Product detail",
    path: "/app/products/prod_0",
    element: <ProductDetailPage />,
    data: productDetailLoaderData(),
  },
  "product-detail-empty": {
    label: "Product detail — no reviews yet",
    path: "/app/products/prod_0",
    element: <ProductDetailPage />,
    data: productDetailLoaderData({ reviews: false }),
  },
  "product-detail-missing": {
    label: "Product detail — not found",
    path: "/app/products/prod_other",
    element: <ProductDetailPage />,
    data: productDetailLoaderData({ found: false }),
  },
};

/**
 * Stands in for a route action.
 *
 * Mostly a flat success, which is all a screen needs to show that it submitted. The exception
 * is a CSV import: its reply carries a per-row report the screen is supposed to render, and a
 * bare `{ ok: true }` meant the part of the UI that reports unmatched products and unreadable
 * rows could never be seen or tested at all.
 */
async function harnessAction({ request }: { request: Request }) {
  const formData = await request.clone().formData();

  if (String(formData.get("_intent")) === "create-from-csv") {
    return {
      ok: true,
      intent: "create-from-csv",
      message: "3 requests scheduled.",
      csvResult: {
        totalRows: 12,
        created: 3,
        skippedDuplicates: 1,
        missingProducts: [
          { row: 4, reason: 'No product matched "Ceramic Plate (large)"' },
          { row: 7, reason: 'No product matched "trail-32l-backpak"' },
        ],
        errors: [
          { row: 9, reason: "Email address is not valid" },
          { row: 11, reason: "Missing email" },
        ],
      },
    };
  }

  // The Import wizard: three of its four posts carry a payload the screen renders, so a flat
  // success would leave the mapping step, the dry-run report and the completed-import state
  // unreachable in the harness — and therefore untestable.
  const intent = String(formData.get("_intent"));

  // Email Studio's preview: the screen posts the draft and renders what comes back.
  //
  // Import posts `_intent: "preview"` too — its dry run — so the two are told apart by what
  // they carry. Import always sends `fileContent`; Email Studio never does. Without this the
  // Email Studio stand-in answered Import's dry runs with an HTML page.
  if (intent === "preview" && !formData.has("fileContent")) {
    return {
      ok: true,
      intent: "preview",
      html: emailPreviewHtml(
        String(formData.get("subject") ?? ""),
        String(formData.get("heading") ?? ""),
        String(formData.get("previewTheme") || formData.get("theme") || "light"),
      ),
    };
  }

  if (intent === "detect") {
    return { ok: true, intent: "detect", detection: importDetection(String(formData.get("fileContent") ?? "")) };
  }

  if (intent === "preview" || intent === "import") {
    return { ok: true, intent, result: importRunResult({ dryRun: intent === "preview" }) };
  }

  if (intent === "undo") {
    return { ok: true, intent: "undo", message: "Undone — 388 reviews removed." };
  }

  if (intent === "setPoweredBy") {
    return { ok: true, intent, showing: String(formData.get("show")) === "true" };
  }

  if (intent === "verifyImported") {
    const cursor = String(formData.get("cursor") ?? "") || null;
    return { ok: true, intent: "verifyImported", progress: importVerificationProgress(cursor) };
  }

  return { ok: true };
}

const key = new URLSearchParams(window.location.search).get("screen") ?? "reviews";
const screen = SCREENS[key] ?? SCREENS.reviews;

const router = createMemoryRouter(
  [
    {
      // The shell route, by its real flat-routes id. Screens read the redesign flag from this
      // route's data (components/ui/useRedesignEnabled.ts), so without it here every screen
      // would render its legacy branch and the harness could never show a rebuilt one. No
      // element: a route with children and none renders an Outlet.
      id: "routes/app",
      path: "/",
      loader: () => ({ apiKey: "", storeName: "Verve Outdoor", redesign: screen.redesign === true }),
      children: [
        {
          path: screen.path,
          element: screen.element,
          loader: async () => {
            // Counted so a browser test can tell a screen that re-runs its loader on mount — a
            // navigation nobody asked for — from one that loads once.
            const counter = window as unknown as { __harnessLoaderRuns?: number };
            counter.__harnessLoaderRuns = (counter.__harnessLoaderRuns ?? 0) + 1;
            if (screen.loaderDelayMs) {
              await new Promise((resolve) => setTimeout(resolve, screen.loaderDelayMs));
            }
            return screen.data;
          },
          action: harnessAction,
        },
        // Several screens load data from a RESOURCE route through a fetcher — app.requests.tsx's
        // "Send Request" reaches /app/requests/orders, for instance. Those routes render no UI, so
        // they are not screens and have no SCREENS entry, but without a route to match them
        // React Router answers the fetcher with a 404 and the DEFAULT ErrorBoundary replaces the
        // whole page with "Unexpected Application Error!". That looked exactly like a crash in the
        // Requests screen during the 2026-11-10 interaction sweep, and was not one.
        //
        // A catch-all under /app returning an empty payload keeps the router whole, so a fetcher
        // resolves to "no results" — a state the UI is built to handle — and the sweep can carry
        // on into the drawer the fetcher opens.
        {
          // The send picker's own resource route, with real-shaped order rows rather than the
          // catch-all's empty payload — an empty picker cannot show that a line item already
          // reviewed is offered as ineligible rather than hidden.
          path: "/app/requests/orders",
          loader: () => requestOrdersResponse(),
        },
        {
          path: "/app/*",
          loader: () => ({ orders: [], products: [], results: [], hasMore: false, nextCursor: null, error: null }),
          action: harnessAction,
        },
      ],
    },
  ],
  { initialEntries: [`${screen.path}${screen.query ?? ""}`] },
);

// In-app links do nothing here.
//
// The screens render real <a href="/app/..."> anchors, which is correct: inside Shopify Admin
// App Bridge turns those into route changes. The harness has no App Bridge, so a click is a
// full document navigation that lands on /app/whatever with no `?screen=`, and the harness
// boots on its default screen instead. That is what made a browser test fail with a page it
// had never asked for, and it cost an hour to find.
//
// Swallowing the click keeps the screen under test on screen. Navigating between screens is
// what the `?screen=` parameter is for.
document.addEventListener(
  "click",
  (event) => {
    const anchor = (event.target as HTMLElement | null)?.closest?.("a[href^='/app']");
    if (anchor) event.preventDefault();
  },
  true,
);

document.title = `${screen.label} — Imagyn design review`;
// Published for the browser tests (tools/preview/e2e), so they cover every screen registered
// above without keeping a second list in step with this one.
document.documentElement.dataset.screens = Object.keys(SCREENS).join(",");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PolarisAppProvider i18n={enTranslations}>
      <RouterProvider router={router} />
    </PolarisAppProvider>
  </StrictMode>,
);
