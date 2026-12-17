import { DEFAULT_PRODUCT_REVIEWS_SETTINGS } from "../../app/services/productReviewsSettings.shared";
// Fixture data shaped exactly like each route's loader return.
//
// Deliberately hostile where it matters: long product titles, a long customer name, a long
// review body, mixed statuses and media counts. A fixture of tidy short strings would hide
// precisely the truncation and wrapping problems this harness exists to find.

const PRODUCTS = [
  "Brown Ceramic Plate - Rustic Charm for Every Meal",
  "Merino Wool Crew Neck Sweater — Charcoal, Unisex, Pre-Shrunk",
  "Trail 32L Backpack",
  "Cast Iron Skillet",
];

const BODIES = [
  "Arrived two days early and the finish is genuinely better than the photos suggest. I have washed it several times now with no fading at all, and the colour has held up perfectly.",
  "Comfortable and well made, though I would order a size up next time.",
  "The material feels thinner than described and one seam was already loose on arrival. Support replaced it quickly which I appreciated, and the replacement has been flawless.",
  "Exactly as described. Quick postage.",
];

const NAMES = ["Amelia Hartley", "Thomas Abernathy-Whitfield", "Yuki Tanaka", "Priya Raghunathan", "Dan O."];

function review(index: number) {
  const status = (["APPROVED", "PENDING", "REJECTED"] as const)[index % 3];
  return {
    id: `rev_${index}`,
    storeId: "store_1",
    productId: `prod_${index % PRODUCTS.length}`,
    productTitle: PRODUCTS[index % PRODUCTS.length],
    rating: (index % 5) + 1,
    title: ["Excellent quality and fast delivery", "Good but the sizing runs small", "Not what I expected", null][index % 4],
    content: BODIES[index % BODIES.length],
    reviewerName: NAMES[index % NAMES.length],
    reviewerEmail: "customer@example.com",
    reviewerLocation: "Manchester, UK",
    verifiedPurchase: index % 2 === 0,
    status,
    isPublished: status === "APPROVED",
    helpfulCount: index * 3,
    notHelpfulCount: 0,
    featured: index === 0,
    reply: index === 1 ? "Thanks so much for the kind words — glad it arrived early!" : null,
    repliedAt: index === 1 ? new Date("2026-11-02").toISOString() : null,
    photoUrls: null,
    deletedAt: null,
    archivedAt: null,
    hiddenReason: status === "REJECTED" ? "spam" : null,
    hiddenAt: status === "REJECTED" ? new Date("2026-11-03").toISOString() : null,
    moderationStatus: null,
    moderationReason: null,
    externalId: null,
    importSource: index === 3 ? "judgeme" : null,
    importBatchId: null,
    sourceVerified: null,
    createdAt: new Date(2026, 10, 1 + (index % 7)).toISOString(),
    updatedAt: new Date(2026, 10, 1 + (index % 7)).toISOString(),
    product: { id: `prod_${index % PRODUCTS.length}`, name: PRODUCTS[index % PRODUCTS.length] },
    // A real file, not "": a stored ReviewMedia row always has a url, and React 19 reports an
    // empty src as an error because the browser would refetch the page for it.
    // Review 0 carries a VIDEO as well as a photo, because a video thumbnail and its delete
    // control are laid out differently from a photo's, and the real admin showed the delete
    // button sitting over the play mark — something a photo-only fixture never draws.
    media:
      index === 0
        ? [
            { id: `m_${index}`, type: "IMAGE", url: "/preview-media/one.svg", thumbnailUrl: "/preview-media/one.svg" },
            { id: `v_${index}`, type: "VIDEO", url: "/preview-media/clip.mp4", thumbnailUrl: null },
          ]
        : index % 3 === 0
          ? [{ id: `m_${index}`, type: "IMAGE", url: "/preview-media/one.svg", thumbnailUrl: "/preview-media/one.svg" }]
          : [],
    reward: null,
  };
}

export function reviewsLoaderData({ empty = false, error = false } = {}) {
  const reviews = empty || error ? [] : Array.from({ length: 12 }, (_, index) => review(index));

  return {
    reviews,
    statusCounts: empty
      ? { all: 0, archived: 0, PENDING: 0, APPROVED: 0, REJECTED: 0 }
      : { all: 83, archived: 6, PENDING: 12, APPROVED: 64, REJECTED: 7 },
    focusReviewId: "",
    focusReplyEditor: false,
    nextCursor: empty ? null : "rev_11",
    hasMore: !empty,
    totalCount: empty ? 0 : 83,
    // A real-length summary for the first product, so the detail panel draws its "What
    // customers say" block. It was empty here, which is why the panel's overlap — summary
    // painted over the Customer/Product rows — was only found in the real admin.
    aiSummaries:
      empty || error
        ? {}
        : {
            prod_0: {
              id: "sum_rev",
              productId: "prod_0",
              summary:
                "Customers generally praise the Brown Ceramic Plate for its beauty, substantial weight, " +
                "and premium finish. Many appreciate its handmade feel and unique imperfections. However, " +
                "some reviews mention minor issues like slight colour discrepancies and small scuffs upon " +
                "arrival. Overall, the product is well received, with a few mixed experiences.",
              positives: ["Beautiful finish", "Substantial weight"],
              negatives: ["Colour discrepancies"],
              recommendation: "This product is best for those seeking a beautiful, everyday ceramic plate.",
              reviewCountUsed: 16,
              provider: "openai",
              modelUsed: "gpt-4o-mini",
              generatedAt: new Date("2026-11-08").toISOString(),
              updatedAt: new Date("2026-11-08").toISOString(),
            },
          },
    error: error ? "The database did not respond in time." : null,
    search: "",
    status: "",
    rating: "",
    product: "",
    dateFrom: "",
    dateTo: "",
    verifiedPurchase: false,
    archived: false,
    sort: "newest",
  };
}

function question(index: number) {
  const answered = index % 2 === 0;
  return {
    id: `q_${index}`,
    storeId: "store_1",
    productId: `prod_${index % PRODUCTS.length}`,
    productTitle: PRODUCTS[index % PRODUCTS.length],
    askerName: NAMES[index % NAMES.length],
    askerEmail: "customer@example.com",
    body: [
      "Is this dishwasher safe, or does the glaze need hand washing?",
      "Does it run true to size?",
      "How long does delivery usually take to the Highlands?",
    ][index % 3],
    answer: answered ? "Yes — it is dishwasher safe on the top rack. We'd avoid very long cycles." : null,
    answeredAt: answered ? new Date("2026-11-04").toISOString() : null,
    status: answered ? "PUBLISHED" : "PENDING",
    hiddenReason: null,
    hiddenAt: null,
    deletedAt: null,
    createdAt: new Date(2026, 10, 1 + index).toISOString(),
    updatedAt: new Date(2026, 10, 1 + index).toISOString(),
    product: { id: `prod_${index % PRODUCTS.length}`, name: PRODUCTS[index % PRODUCTS.length] },
  };
}

export function questionsLoaderData({ empty = false, storefrontEnabled = false } = {}) {
  const questions = empty ? [] : Array.from({ length: 6 }, (_, index) => question(index));
  return {
    questions,
    totalCount: questions.length,
    counts: empty ? { all: 0, answered: 0, unanswered: 0 } : { all: 14, answered: 9, unanswered: 5 },
    tab: "",
    search: "",
    storefrontEnabled,
  };
}

// --------------------------------------------------------------------- Dashboard

function pillar(status: string, percent: number, reason: string) {
  return { status, percent, reason };
}

export function dashboardLoaderData({ fresh = false, unpublished = false } = {}) {
  // `fresh` is the state that matters most and is hardest to see any other way: a merchant
  // who installed sixty seconds ago, with nothing done and nothing collected.
  // A real state that neither of the other two cover: reviews have arrived but none are
  // published yet, so every "share of published" figure has a zero denominator. This is where
  // a dashboard is most tempted to print a confident 0%.
  const stats = unpublished
    ? {
        totalReviews: 12,
        publishedReviews: 0,
        pendingReviews: 12,
        averageRating: 0,
        recentReviews: reviewsLoaderData().reviews.slice(0, 3),
        autoPublishedToday: 0,
        heldByRules: 0,
        verifiedReviews: 0,
        ratingCounts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      }
    : fresh
    ? {
        totalReviews: 0,
        publishedReviews: 0,
        pendingReviews: 0,
        averageRating: 0,
        recentReviews: [],
        autoPublishedToday: 0,
        heldByRules: 0,
        verifiedReviews: 0,
        ratingCounts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      }
    : {
        totalReviews: 83,
        publishedReviews: 64,
        pendingReviews: 12,
        averageRating: 4.6,
        recentReviews: reviewsLoaderData().reviews.slice(0, 5),
        autoPublishedToday: 3,
        heldByRules: 2,
        verifiedReviews: 51,
        // Sums to publishedReviews (64), as the real getStoreReviewStats guarantees —
        // ratingCounts is scoped to APPROVED reviews. It summed to 83 here, which is
        // totalReviews, and made the Dashboard's distribution add up to 130%.
        ratingCounts: { 5: 38, 4: 14, 3: 7, 2: 3, 1: 2 },
      };

  return {
    storeName: "Verve Outdoor",
    storeDomain: "verveoutdoor.com",
    stats,
    requestStats: fresh
      ? { totalCount: 0, sent: 0, completed: 0, completionRate: 0, scheduled: 0, pending: 0 }
      : { totalCount: 240, sent: 212, completed: 83, completionRate: 0.39, scheduled: 18, pending: 10 },
    storeAiSummary: fresh
      ? null
      : {
          summary:
            "Customers consistently praise the build quality and the speed of delivery. The most common criticism is sizing, which several reviewers describe as running small.",
          recommendation: "Consider adding a sizing note to the product pages.",
          updatedAt: new Date("2026-11-06").toISOString(),
        },
    productCoverage: fresh ? { totalProducts: 12, withoutReviews: 12 } : { totalProducts: 12, withoutReviews: 4 },
    rewardStats: null,
    setupGuide: [
      { key: "plan", label: "Choose your plan", description: "Pick the plan that fits your store — Starter is free.", href: "/app/billing", done: !fresh },
      {
        key: "widget",
        label: "Set up your review widget",
        description:
          "Choose how reviews appear on your storefront, then add the widget to your theme — reviews only show once it is in place.",
        href: "/app/widgets",
        done: !fresh,
      },
      { key: "reviews", label: "Collect or import your first review", description: "Import from Judge.me, Loox, Stamped, or a generic CSV, or wait for your first customer review.", href: "/app/reviews", done: !fresh },
      { key: "requests", label: "Send your first review request", description: "Ask a real customer for a review from a Shopify order, a customer list, or a CSV upload.", href: "/app/requests", done: false },
      { key: "brand", label: "Customize your brand appearance", description: "Match your storefront's colors, fonts, and layout to your brand.", href: "/app/appearance", done: false },
    ],
    trust: {
      status: fresh ? "not_certified" : "certified",
      pillars: {
        reviewPractices: pillar(fresh ? "not_met" : "met", fresh ? 0 : 61, "Verified reviews as a share of all published reviews."),
        paymentMethods: pillar("met", 100, "A trusted payment method is enabled."),
        policy: pillar(fresh ? "unknown" : "met", 100, "A refund policy is published."),
        storeHistory: pillar("met", 100, "The store has been trading long enough."),
      },
      verifiedReviewCount: fresh ? 0 : 51,
      verifiedAverageRating: fresh ? 0 : 4.7,
      paused: false,
      everCertified: !fresh,
      certifiedAt: fresh ? null : new Date("2026-10-20").toISOString(),
      lastCheckedAt: new Date("2026-11-08").toISOString(),
    },
    appStoreUrl: null,
    automation: { isApproved: true, isLive: true, canUse: !fresh, isEnabled: !fresh },
  };
}

// ----------------------------------------------------------------- Brand Studio

import { getDefaultAppearanceTokens } from "../../app/services/appearance.shared";

/** Uses the REAL default tokens, so this is genuinely what a fresh install looks like. */
export function appearanceLoaderData({ fresh = true, pro = true } = {}) {
  return {
    tokens: getDefaultAppearanceTokens(),
    preset: "editorial",
    canUseBrandStudio: pro,
    // `isActive` on each, and `surfaceOverrides` as the keyed object the loader builds. They
    // were missing and an empty array respectively, so the harness could never show which
    // saved theme was in use, nor a widget with its own look.
    savedThemes: fresh
      ? []
      : [
          { id: "t1", name: "Holiday", preset: "amber", isActive: false, createdAt: new Date("2026-10-01").toISOString() },
          { id: "t2", name: "Everyday", preset: "ink", isActive: true, createdAt: new Date("2026-09-12").toISOString() },
        ],
    surfaceOverrides: fresh ? {} : { trust_badge: { colors: { starColor: "#1f3a34" } } },
    // A Free store installed since the badge existed: shown, and only Pro may hide it.
    poweredBy: { showing: true, canHide: pro, lockedOn: !pro },
  };
}

// ----------------------------------------------------------------- Email Studio

import { getDefaultEmailTemplateContent } from "../../app/services/email.shared";

/** Uses the real shipped defaults, so this is what a merchant who never opens the editor has. */
export function emailStudioLoaderData({
  pro = true,
  withLogo = false,
  type = "review_request" as "review_request" | "reminder_1" | "reminder_final" | "reward",
} = {}) {
  return {
    type,
    content: getDefaultEmailTemplateContent(type),
    storeName: "Verve Outdoor",
    canUseCustomBranding: pro,
    canUseEmailReminders: pro,
    canUseBrandedEmailSender: pro,
    emailSenderName: pro ? "Verve Outdoor" : null,
    senderIdentity: {
      displayName: "Verve Outdoor",
      fromAddress: "requests+verveoutdoor.com@notifications.imagyn.co",
      fromAddressIsMerchantScoped: true,
      fromAddressConfigured: true,
      replyTo: "hello@verveoutdoor.com",
      replyToSource: "verified-store",
    },
    sharedBranding: {
      emailLogoUrl: withLogo ? "https://cdn.shopify.com/s/files/1/0000/0000/files/logo.png" : null,
      emailLogoDarkUrl: null,
      // Always null now: the Admin API has no shop.brand (see shopBrandLogo.server.ts).
      shopBrandLogoUrl: null,
    },
  };
}

// ------------------------------------------------------------- Settings › Coupons

export function couponsLoaderData({ empty = false } = {}) {
  const coupons = empty
    ? []
    : [
        {
          id: "c1",
          name: "Thanks for reviewing",
          status: "active" as const,
          discountType: "percentage" as const,
          discountValue: 10,
          eligibility: "all" as const,
          minimumOrderAmount: 25,
          startsAt: new Date("2026-10-01").toISOString(),
          endsAt: new Date("2026-12-31").toISOString(),
          usageLimit: 500,
          perCustomerLimit: 1,
          customerTargeting: "all" as const,
          specificCustomerIds: [],
          shopifyDiscountId: "gid://shopify/DiscountCodeNode/123",
          discountCode: "THANKSFORR-9K2XQ1",
          createdAt: new Date("2026-10-01").toISOString(),
          updatedAt: new Date("2026-11-01").toISOString(),
          issuedCount: 3,
        },
        {
          id: "c2",
          name: "Winter photo reviews",
          status: "paused" as const,
          discountType: "fixed_amount" as const,
          discountValue: 5,
          eligibility: "new_customers" as const,
          minimumOrderAmount: null,
          startsAt: new Date("2026-11-01").toISOString(),
          endsAt: null,
          usageLimit: null,
          perCustomerLimit: 1,
          customerTargeting: "all" as const,
          specificCustomerIds: [],
          shopifyDiscountId: "gid://shopify/DiscountCodeNode/456",
          discountCode: "WINTERPHOT-4B8ZZ0",
          createdAt: new Date("2026-11-01").toISOString(),
          updatedAt: new Date("2026-11-05").toISOString(),
          issuedCount: 0,
        },
        {
          id: "c3",
          name: "Draft — spring campaign",
          status: "draft" as const,
          discountType: "percentage" as const,
          discountValue: 15,
          eligibility: "all" as const,
          minimumOrderAmount: null,
          startsAt: new Date("2026-11-08").toISOString(),
          endsAt: null,
          usageLimit: null,
          perCustomerLimit: 1,
          customerTargeting: "all" as const,
          specificCustomerIds: [],
          shopifyDiscountId: null,
          discountCode: null,
          createdAt: new Date("2026-11-08").toISOString(),
          updatedAt: new Date("2026-11-08").toISOString(),
          issuedCount: 0,
        },
      ];

  return {
    coupons,
    // Only campaigns that have issued anything appear here — matching the loader.
    redemptionsByCoupon: empty
      ? {}
      : {
          c1: [
            {
              id: "r1",
              couponId: "c1",
              customerEmail: "amelia.hartley@example.com",
              discountCode: "THANKSFORR-9K2XQ1-AB12",
              status: "issued" as const,
              reason: null,
              createdAt: new Date("2026-11-02").toISOString(),
            },
            {
              id: "r2",
              couponId: "c1",
              customerEmail: "thomas.abernathy-whitfield@example.com",
              discountCode: "THANKSFORR-9K2XQ1-CD34",
              status: "revoked" as const,
              reason: null,
              createdAt: new Date("2026-11-03").toISOString(),
            },
            {
              id: "r3",
              couponId: "c1",
              customerEmail: "yuki.tanaka@example.com",
              discountCode: null,
              status: "failed" as const,
              reason: "Shopify rejected the discount code.",
              createdAt: new Date("2026-11-04").toISOString(),
            },
          ],
        },
    storeDomain: "verveoutdoor.com",
  };
}

// --------------------------------------------------------- Settings › other screens

export function settingsRequestsLoaderData({ pro = true, enabled = true } = {}) {
  return {
    autoRequestEnabled: enabled,
    autoRequestDelayDays: 7,
    planIncludesAutomaticRequests: pro,
    reminderEmailsEnabled: enabled,
    planIncludesEmailReminders: pro,
    reminder1DelayDays: 3,
    reminderFinalDelayDays: 7,
  };
}

export function settingsModerationLoaderData({ enabled = true } = {}) {
  return {
    moderation: {
      enabled,
      minRating: 4,
      requireVerified: false,
      holdLinks: true,
      holdProfanity: true,
      bannedWords: "competitor\nscam",
      notifyOnHold: true,
      notifyEmail: "owner@verveoutdoor.com",
    },
    newReviewNotification: { enabled: true, email: "owner@verveoutdoor.com" },
    webReviews: { policy: "everyone", emailConfirmation: false },
  };
}

// `feed` matches FeedReadiness exactly.
//
// It did not before: the fixture supplied `enabled`, `token` and `url`, none of which
// getFeedReadiness returns. The screen reads feedEnabled, feedUrl, distributionFeedUrl,
// eligibleReviewCount, excludedReviewCount, excludedReasons and hasStoreDomain — so the
// harness was rendering a feed card with an undefined switch and no counts, and nothing
// reported it.
export function settingsSeoLoaderData({ pro = true, feedOff = false } = {}) {
  return {
    canUseAI: pro,
    feed: {
      feedEnabled: !feedOff,
      feedUrl: "https://app.imagyn.co/feeds/verveoutdoor/google.xml",
      distributionFeedUrl: "https://app.imagyn.co/feeds/verveoutdoor/reviews.json",
      hasStoreDomain: true,
      eligibleReviewCount: 58,
      // Both exclusion reasons are non-zero, because which one it is decides what the
      // merchant does next, and a screen that only prints the total cannot say.
      excludedReviewCount: 6,
      excludedReasons: { noProductHandle: 4, missingContent: 2 },
    },
    reviewSiteUrl: "https://app.imagyn.co/reviews-site/verve-outdoor",
    storeAiSummary: {
      summary: "Shoppers highlight build quality and fast delivery; sizing is the recurring criticism.",
      recommendation: "Add a sizing note to product pages.",
      reviewCountUsed: 64,
      generatedAt: new Date("2026-11-06").toISOString(),
    },
    aiSummaryOnProductReviewsEnabled: true,
    aiSummaryOnStoreReviewsEnabled: false,
    aiSummaryOnCarouselEnabled: false,
    aiSummaryOnReviewSiteEnabled: false,
    // Opt-in since 2026-11-08 — a fresh store is private until the merchant chooses.
    publicNetworkEnabled: false,
    isDevelopmentStore: false,
  };
}

export function settingsTrustLoaderData() {
  return { storeDomain: "verveoutdoor.com", trust: dashboardLoaderData().trust };
}

// ---------------------------------------------------------------------- Widgets

import { getDefaultWidgetSettings } from "../../app/services/widget.shared";

const INSTALL_KEYS = [
  "product-reviews-widget",
  "product-rating-badge",
  "collection-rating-badge",
  "review-carousel",
  "store-reviews",
  "ai-review-summary",
  "store-ai-summary",
] as const;

/**
 * `fresh` is a merchant who installed minutes ago: no saved widget, nothing in the theme.
 * `existing` has a configured widget and a mix of real detection outcomes, including the
 * "unknown" state — which is the one most likely to be rendered carelessly.
 */
export function widgetsLoaderData({ fresh = true, pro = true } = {}) {
  return {
    widgets: fresh
      ? []
      : [
          {
            id: "w1",
            storeId: "store_1",
            productId: null,
            name: "Product reviews",
            type: "review-list" as const,
            settings: getDefaultWidgetSettings("review-list"),
            createdAt: new Date("2026-10-02").toISOString(),
            updatedAt: new Date("2026-11-01").toISOString(),
          },
        ],
    shop: "verveonline.myshopify.com",
    error: null,
    canUseMultipleWidgetThemes: pro,
    canUseVideoReviewsCarousel: pro,
    proPlan: { name: "Pro", price: 15, currencyCode: "USD" },
    appearanceTokens: getDefaultAppearanceTokens(),
    apiKey: "preview-client-id",
    installStatus: Object.fromEntries(
      INSTALL_KEYS.map((key, index) => [
        key,
        fresh
          ? { state: "not-installed" as const }
          : index === 0
            ? { state: "installed" as const, checkedUrl: "https://verveoutdoor.com/products/brown-ceramic-plate" }
            : index === 1
              ? { state: "unknown" as const, reason: "The storefront is password protected, so it could not be checked." }
              : { state: "not-installed" as const },
      ]),
    ),
  };
}

// -------------------------------------------------------------------- Analytics

export function analyticsLoaderData({ empty = false, pro = true } = {}) {
  const series = (counts: number[]) =>
    empty
      ? []
      : counts.map((count, i) => ({
          date: new Date(2026, 9, 27 + i).toISOString().slice(0, 10),
          count,
        }));

  // Two distinct series. They were the same array, so both charts drew an identical shape —
  // which is exactly what fabricated data looks like, and the point of this screen is that
  // none of it is.
  const reviewTrend = series([2, 5, 3, 8, 6, 4, 9, 7, 3, 5, 11, 6, 4, 8]);
  const requestTrend = series([14, 9, 11, 18, 22, 7, 6, 19, 24, 16, 12, 9, 15, 20]);

  return {
    range: "30d",
    reviewAnalytics: {
      range: "30d",
      totalReviews: empty ? 0 : 83,
      averageRating: empty ? 0 : 4.6,
      ratingCounts: empty ? { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } : { 1: 2, 2: 5, 3: 9, 4: 19, 5: 48 },
      statusCounts: empty
        ? { approved: 0, pending: 0, rejected: 0 }
        : { approved: 64, pending: 12, rejected: 7 },
      trend: reviewTrend,
    },
    requestAnalytics: {
      range: "30d",
      totalRequests: empty ? 0 : 240,
      sent: empty ? 0 : 212,
      completed: empty ? 0 : 83,
      completionRate: empty ? 0 : 0.39,
      trend: requestTrend,
    },
    // null when the plan does not include analytics, exactly as the loader does — it only
    // calls getConversionInsights when permissions.canUseAnalytics is true. The fixture used
    // to return the full object regardless, so a Free-plan screen could be built against data
    // it would never actually receive.
    conversionInsights: !pro ? null : {
      range: "30d",
      averageTimeToConversionHours: empty ? null : 41.5,
      bySource: empty
        ? []
        : [
            { source: "order", sent: 180, completed: 72, completionRate: 0.4 },
            { source: "manual", sent: 32, completed: 11, completionRate: 0.34 },
          ],
      byDelayBucket: empty
        ? []
        : [
            { bucket: "0–3 days", sent: 40, completed: 11, completionRate: 0.28 },
            { bucket: "4–7 days", sent: 120, completed: 55, completionRate: 0.46 },
            { bucket: "8+ days", sent: 52, completed: 17, completionRate: 0.33 },
          ],
    },
    aiDigest: empty || !pro
      ? null
      : [
          {
            productId: "prod_0",
            productName: "Brown Ceramic Plate - Rustic Charm for Every Meal",
            recommendation: "Add a dishwasher-safe note to the description.",
            positives: ["Weight and finish", "Arrives well packaged"],
            negatives: ["Unclear whether it is dishwasher safe"],
            reviewCountUsed: 31,
            generatedAt: new Date("2026-11-06").toISOString(),
          },
        ],
    canUseAnalytics: pro,
  };
}

// ------------------------------------------------- Settings › index, rewards, referrals

export function settingsIndexLoaderData({ pro = true } = {}) {
  return {
    planName: pro ? "Pro" : "Starter",
    autoRequestEnabled: true,
    reminderEmailsEnabled: true,
    reminder1DelayDays: 3,
    reminderFinalDelayDays: 7,
    canUseAutomaticReviewRequests: pro,
    canUseEmailReminders: pro,
    canUseCustomBranding: pro,
  };
}

export function settingsRewardsLoaderData({ enabled = true, empty = false } = {}) {
  return {
    settings: {
      enabled,
      valueType: "percentage" as const,
      value: 10,
      requireVerified: true,
      requirePhoto: false,
      requireVideo: false,
    },
    stats: empty
      ? { issued: 0, pending: 0, failed: 0, ineligible: 0 }
      : { issued: 42, pending: 1, failed: 2, ineligible: 17 },
  };
}

// Field names match ReferralProgramSettings and ReferralRecord exactly.
//
// They did not before: this fixture invented `advocateRewardType`, `friendRewardValue`,
// `advocateEmail`, `clicks` and `conversions`, none of which the service returns. The legacy
// screen read `referrerValueType` and `conversionCount` off it and got undefined — so the
// harness was showing a referral program with blank reward types, and nothing said so.
export function settingsReferralsLoaderData({ empty = false } = {}) {
  return {
    program: {
      enabled: !empty,
      referrerValueType: "percentage" as const,
      referrerValue: 10,
      refereeValueType: "percentage" as const,
      refereeValue: 15,
      minimumOrderAmount: null,
    },
    referrals: empty
      ? []
      : [
          {
            id: "ref1",
            referrerEmail: "amelia.hartley@example.com",
            referrerName: "Amelia Hartley",
            code: "AMELIA-4F2X",
            createdAt: new Date("2026-10-20").toISOString(),
            conversionCount: 3,
            rewardedCount: 2,
          },
          {
            // A code nobody has used. The row has to read as "nothing yet", not as a failure.
            id: "ref2",
            referrerEmail: "jonas.p@example.com",
            referrerName: null,
            code: "JONAS-9QK1",
            createdAt: new Date("2026-11-04").toISOString(),
            conversionCount: 0,
            rewardedCount: 0,
          },
        ],
  };
}

// --------------------------------------------------------------------- Requests

const REQUEST_STORE = {
  id: "store_1",
  name: "Verve Outdoor",
  domain: "verveoutdoor.com",
  emailSenderName: "Verve Outdoor",
  emailLogoUrl: null,
  emailLogoDarkUrl: null,
  shopBrandLogoUrl: null,
};

function reviewRequest(index: number) {
  // A spread of real lifecycle states, including the ones that are easy to render wrong:
  // scheduled but not sent, sent but never opened, and completed.
  const states = ["scheduled", "sent", "sent", "completed", "failed"] as const;
  const status = states[index % states.length];
  const sent = status !== "scheduled";
  const completed = status === "completed";

  return {
    id: `req_${index}`,
    name: NAMES[index % NAMES.length],
    email: `customer${index}@example.com`,
    orderNumber: `#10${40 + index}`,
    customMessage: index === 2 ? "Hope the plates arrived safely!" : null,
    requestToken: `tok_${index}`,
    delayDays: 7,
    scheduledFor: new Date(2026, 10, 1 + index).toISOString(),
    sentAt: sent ? new Date(2026, 10, 2 + index).toISOString() : null,
    openedAt: sent && index % 2 === 0 ? new Date(2026, 10, 3 + index).toISOString() : null,
    reviewedAt: completed ? new Date(2026, 10, 4 + index).toISOString() : null,
    status,
    source: index % 3 === 0 ? "order" : "manual",
    shopifyOrderId: index % 3 === 0 ? `gid://shopify/Order/${1000 + index}` : null,
    sendAttempts: status === "failed" ? 3 : 1,
    reminder1SentAt: sent && index % 2 === 1 ? new Date(2026, 10, 5 + index).toISOString() : null,
    reminderFinalSentAt: null,
    createdAt: new Date(2026, 10, 1 + index).toISOString(),
    updatedAt: new Date(2026, 10, 4 + index).toISOString(),
    store: REQUEST_STORE,
    // Most requests exist because of a product; a few are general. Both render differently,
    // and the screen was drawing every row as "General request" while this was missing.
    product:
      index % 4 === 3
        ? null
        : { id: `prod_${index % PRODUCTS.length}`, name: PRODUCTS[index % PRODUCTS.length], featuredImage: null },
  };
}

export function requestsLoaderData({ empty = false, pro = true, error = null as string | null } = {}) {
  const requests = empty || error ? [] : Array.from({ length: 10 }, (_, i) => reviewRequest(i));
  return {
    requests,
    customers: empty ? [] : NAMES.map((name, i) => ({ name, email: `customer${i}@example.com` })),
    products: PRODUCTS.map((name, i) => ({ id: `prod_${i}`, name, storeId: "store_1" })),
    totalCount: empty || error ? 0 : 42,
    page: 1,
    // The loader's real page size. It was 25 here, which made the harness disagree with the
    // screen about how many pages there are.
    pageSize: 10,
    search: "",
    status: "",
    dateFilter: "all",
    sortBy: "createdAt",
    sortDir: "desc",
    error,
    canUseEmailReminders: pro,
  };
}

/**
 * What /app/requests/orders returns — real-shaped Shopify order rows for the send picker.
 *
 * Deliberately mixed: one line item that can be chosen, and one of each reason a line item
 * cannot be, since those branches are the ones that render wrong.
 */
export function requestOrdersResponse() {
  return {
    ok: true as const,
    orders: [
      {
        shopifyOrderId: "gid://shopify/Order/2001",
        orderNumber: "#1091",
        processedAt: new Date(2026, 10, 2).toISOString(),
        customerName: "Amelia Hartley",
        customerEmail: "amelia@example.com",
        displayFulfillmentStatus: "FULFILLED",
        lineItems: [
          {
            shopifyLineItemId: "gid://shopify/LineItem/1",
            title: PRODUCTS[0],
            quantity: 1,
            shopifyProductId: "gid://shopify/Product/1",
            localProductId: "prod_0",
            localProductName: PRODUCTS[0],
            localProductImage: null,
            hasExistingReview: false,
            hasPendingRequest: false,
            hasSentRequest: false,
          },
          {
            shopifyLineItemId: "gid://shopify/LineItem/2",
            title: PRODUCTS[1],
            quantity: 2,
            shopifyProductId: "gid://shopify/Product/2",
            localProductId: "prod_1",
            localProductName: PRODUCTS[1],
            localProductImage: null,
            hasExistingReview: true,
            hasPendingRequest: false,
            hasSentRequest: false,
          },
        ],
      },
      {
        shopifyOrderId: "gid://shopify/Order/2002",
        orderNumber: "#1092",
        processedAt: new Date(2026, 10, 4).toISOString(),
        customerName: "Dan O.",
        customerEmail: "dan@example.com",
        displayFulfillmentStatus: "UNFULFILLED",
        lineItems: [
          {
            shopifyLineItemId: "gid://shopify/LineItem/3",
            title: PRODUCTS[2],
            quantity: 1,
            shopifyProductId: "gid://shopify/Product/3",
            localProductId: "prod_2",
            localProductName: PRODUCTS[2],
            localProductImage: null,
            hasExistingReview: false,
            hasPendingRequest: true,
            hasSentRequest: false,
          },
        ],
      },
      {
        // No email on file, or Shopify withholding it — either way it cannot be chosen.
        shopifyOrderId: "gid://shopify/Order/2003",
        orderNumber: "#1093",
        processedAt: new Date(2026, 10, 5).toISOString(),
        customerName: null,
        customerEmail: null,
        displayFulfillmentStatus: "FULFILLED",
        lineItems: [
          {
            shopifyLineItemId: "gid://shopify/LineItem/4",
            title: PRODUCTS[3],
            quantity: 1,
            shopifyProductId: "gid://shopify/Product/4",
            localProductId: "prod_3",
            localProductName: PRODUCTS[3],
            localProductImage: null,
            hasExistingReview: false,
            hasPendingRequest: false,
            hasSentRequest: false,
          },
        ],
      },
    ],
    hasNextPage: true,
    endCursor: "cursor_2",
  };
}

// ---------------------------------------------------------------------- Billing

import { getAllPlans } from "../../app/services/billing/plans";

/** Real plan metadata — the prices and copy a merchant actually sees. */
export function billingLoaderData({ plan = "starter", trialing = false, devStore = false } = {}) {
  return {
    plans: getAllPlans(),
    snapshot: {
      storeId: "store_1",
      plan,
      planStatus: trialing ? "trialing" : plan === "starter" ? "active" : "active",
      isDevelopmentStore: devStore,
      isTrialing: trialing,
      trialEndsAt: trialing ? new Date(Date.now() + 9 * 86_400_000).toISOString() : null,
      hasAccess: devStore || plan !== "starter" || true,
    },
  };
}

// --------------------------------------------------------------------- Products

export function productsLoaderData({ empty = false, syncing = false, error = false } = {}) {
  const products = empty
    ? []
    : PRODUCTS.map((name, index) => ({
        id: `prod_${index}`,
        storeId: "store_1",
        shopifyProductId: `gid://shopify/Product/${900 + index}`,
        name,
        handle: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40),
        vendor: "Verve Outdoor",
        productType: index % 2 === 0 ? "Homeware" : "Apparel",
        status: index === 3 ? "DRAFT" : "ACTIVE",
        featuredImage: null,
        slug: null,
        description: null,
        averageRating: index === 2 ? 0 : 4.2 + index * 0.1,
        totalReviews: index === 2 ? 0 : 7 + index * 4,
        rating5Count: 10,
        rating4Count: 4,
        rating3Count: 2,
        rating2Count: 1,
        rating1Count: 0,
        productGroupId: null,
        // Deliberately not the same value as updatedAt, and null on one row. The rebuilt
        // screen's "Last synced" column reads this field, not updatedAt — review-stat
        // recalculation touches updatedAt, which is why the schema keeps the two apart.
        lastSyncedAt: index === 1 ? null : new Date("2026-10-28").toISOString(),
        createdAt: new Date("2026-09-01").toISOString(),
        updatedAt: new Date("2026-11-02").toISOString(),
      }));

  return {
    products,
    nextCursor: empty ? null : "prod_3",
    hasMore: !empty,
    totalCount: empty ? 0 : 12,
    search: "",
    syncState: syncing
      ? { status: "running", total: 12, synced: 5, failed: 0, startedAt: new Date().toISOString(), finishedAt: null, error: null }
      : { status: "idle", total: 12, synced: 12, failed: 0, startedAt: null, finishedAt: new Date("2026-11-02").toISOString(), error: null },
    // Catalogue-wide, so deliberately larger than the page on screen: the rebuilt screen must
    // report the catalogue, not the five rows it happens to be rendering.
    coverage: empty ? { totalProducts: 0, withoutReviews: 0 } : { totalProducts: 12, withoutReviews: 4 },
    error: error ? "Shopify did not respond. Your products are unchanged." : null,
  };
}

// --------------------------------------------- Settings › Import, Product groups

import { IMPORT_SOURCES } from "../../app/services/importers/types";

/** Uses the real source list, so the "coming soon" gating on Ryviu is the shipped one. */
export function settingsImportLoaderData({ empty = false } = {}) {
  return {
    sources: IMPORT_SOURCES,
    batches: empty
      ? []
      : [
          {
            id: "b1",
            storeId: "store_1",
            source: "judgeme",
            filename: "judgeme-export-2026-11-01.csv",
            totalRows: 412,
            imported: 388,
            duplicates: 19,
            heldForModeration: 3,
            unmatchedRows: 2,
            invalidRows: 0,
            status: "completed",
            errorDetail: null,
            createdAt: new Date("2026-11-01").toISOString(),
            updatedAt: new Date("2026-11-01").toISOString(),
          },
          {
            id: "b2",
            storeId: "store_1",
            source: "loox",
            filename: "loox.csv",
            totalRows: 60,
            imported: 0,
            duplicates: 0,
            heldForModeration: 0,
            unmatchedRows: 60,
            invalidRows: 0,
            // The failure case is the one worth seeing rendered.
            status: "failed",
            errorDetail: { fileErrors: ["No products matched. Check the product handle column."], missingProducts: ["sku-1", "sku-2"] },
            createdAt: new Date("2026-11-03").toISOString(),
            updatedAt: new Date("2026-11-03").toISOString(),
          },
        ],
    // Imported reviews not yet checked against orders; zero on an empty store.
    unverifiedImported: empty ? 0 : 172,
  };
}

/** One chunk of the import page's order verification, as the action returns it. */
export function importVerificationProgress(cursor: string | null) {
  // Two chunks, so the screen's cursor loop is exercised: the first returns a cursor, the
  // second finishes.
  return cursor
    ? { totalEmails: 1, emailsChecked: 1, reviewsChecked: 2, verified: 1, noMatchingOrder: 1, beyondOrderWindow: 1, orderAlreadyUsed: 0, lookupFailed: 0, nextCursor: null }
    : { totalEmails: 3, emailsChecked: 2, reviewsChecked: 3, verified: 2, noMatchingOrder: 1, beyondOrderWindow: 0, orderAlreadyUsed: 0, lookupFailed: 0, nextCursor: "b@example.com" };
}

// ---------------------------------------------------------------------------------------------
// The three screens that reach a merchant through a URL rather than a nav item, and so went
// unrendered until 2026-11-10 even after a sweep that claimed to cover every merchant screen:
// a product's own detail page, and the manual add/edit review forms.
// ---------------------------------------------------------------------------------------------

/** app.reviews_.new — the manual "add a review" form. Only needs the product picker's options. */
export function newReviewLoaderData() {
  return {
    products: PRODUCTS.map((name, index) => ({ id: `prod_${index}`, name })),
  };
}

/**
 * app.reviews_.$id.edit — editing an existing review.
 *
 * `found: false` is the more interesting of the two states and is why this takes a flag: the
 * route returns `review: null` with an error string for any id that is not this store's, which
 * is the tenant-isolation path a merchant hits by editing a URL.
 */
export function editReviewLoaderData({ found = true } = {}) {
  return {
    review: found ? review(1) : null,
    products: PRODUCTS.map((name, index) => ({ id: `prod_${index}`, name })),
    error: found ? null : "Review not found.",
  };
}

/** app.products_.$id — one product, its reviews and its AI summary. */
export function productDetailLoaderData({ found = true, reviews: withReviews = true } = {}) {
  if (!found) {
    return {
      product: null,
      reviews: [],
      reviewsTotalCount: 0,
      aiSummary: null,
      canUseAI: false,
      error: "Product not found.",
    };
  }

  const product = productsLoaderData().products[0];
  const reviews = withReviews ? Array.from({ length: 5 }, (_, index) => review(index)) : [];

  return {
    product,
    reviews,
    reviewsTotalCount: withReviews ? 31 : 0,
    // Every field of ProductAiSummaryRecord, including positives/negatives — the route reads
    // `.length` on both, so an incomplete summary object crashes the screen rather than
    // degrading. Written out in full for that reason.
    aiSummary: withReviews
      ? {
          id: "sum_1",
          productId: product.id,
          summary:
            "Shoppers consistently praise the build quality and the speed of delivery. The most " +
            "common criticism is sizing, which several reviewers describe as running small.",
          positives: ["Build quality", "Fast delivery", "Looks as pictured"],
          negatives: ["Sizing runs small"],
          recommendation: "Add a sizing note to the product description.",
          reviewCountUsed: 31,
          provider: "openai",
          modelUsed: "gpt-4o-mini",
          generatedAt: new Date("2026-11-08").toISOString(),
          updatedAt: new Date("2026-11-08").toISOString(),
        }
      : null,
    canUseAI: true,
    error: null,
  };
}

export function settingsProductGroupsLoaderData({ empty = false } = {}) {
  return {
    groups: empty
      ? []
      : [
          {
            id: "g1",
            name: "Ceramic plates",
            products: [
              { id: "prod_0", name: PRODUCTS[0], totalReviews: 31, averageRating: 4.6 },
              { id: "prod_3", name: PRODUCTS[3], totalReviews: 12, averageRating: 4.2 },
            ],
            createdAt: new Date("2026-10-10").toISOString(),
          },
        ],
    ungroupedProducts: PRODUCTS.slice(1, 3).map((name, i) => ({
      id: `prod_${i + 1}`,
      name,
      totalReviews: 7 + i,
      averageRating: 4.1,
    })),
  };
}

// --------------------------------------------- Settings › Import: action replies
//
// The Import screen's three interesting states (detected columns, dry-run report, completed
// import) all arrive from the action, not the loader, so the harness has to answer the posts
// the screen makes. These stand in for app.settings.import.tsx's action.
//
// The detection below is deliberately crude — it reads the header line and maps two columns by
// name. It is NOT a copy of detectImportColumns, and nothing it returns says anything about the
// real detector: its job is to give the screen a detection to render so the screen's own
// behaviour (which groups open, when Preview unlocks, what the missing-column banner says) can
// be driven for real. The detector itself is tested in app/services/importers.

/** A ColumnDetectionResult for whatever header line the uploaded file starts with. */
export function importDetection(fileContent: string) {
  const headers = (fileContent.split(/\r?\n/)[0] ?? "")
    .split(",")
    .map((header) => header.trim())
    .filter(Boolean);

  const find = (...candidates: string[]) =>
    headers.find((header) => candidates.includes(header.toLowerCase().replace(/[\s_-]/g, "")));

  const detected: Record<string, string> = {};
  const map = (field: string, value: string | undefined) => {
    if (value) detected[field] = value;
  };

  map("rating", find("rating", "stars", "score"));
  map("content", find("content", "body", "review", "reviewbody"));
  map("title", find("title", "reviewtitle"));
  map("reviewerName", find("reviewername", "name", "author"));
  map("product", find("product", "producttitle"));
  map("productHandle", find("producthandle", "handle"));

  const requiredFields = ["rating", "content"];

  return {
    headers,
    detected,
    requiredFields,
    missingRequired: requiredFields.filter((field) => !detected[field]),
  };
}

/** An ImportResult, as a dry run or as a completed import. */
export function importRunResult({ dryRun = true, clean = false } = {}) {
  const issues = clean
    ? { missingProducts: [], ambiguousProducts: [], errors: [], warnings: [], skippedMedia: [] }
    : {
        missingProducts: [
          { row: 14, reason: 'No product matched "Ceramic Plate (large)"' },
          { row: 31, reason: 'No product matched "trail-32l-backpak"' },
        ],
        ambiguousProducts: [{ row: 52, reason: 'Two products are called "Cast Iron Skillet"' }],
        errors: [{ row: 19, reason: "Rating was \"excellent\", which is not a number from 1 to 5" }],
        warnings: [{ row: 7, reason: "Matched by title similarity — check it landed on the right product" }],
        skippedMedia: [{ row: 22, reason: "Photo URL was not https" }],
      };

  const totalRows = 60;
  const unmatchedRows = issues.missingProducts.length;
  const ambiguousRows = issues.ambiguousProducts.length;
  const invalidRows = issues.errors.length;
  const duplicateRows = clean ? 0 : 4;
  const expectedImportedCount = totalRows - unmatchedRows - ambiguousRows - invalidRows - duplicateRows;

  return {
    totalRows,
    imported: expectedImportedCount,
    heldForModeration: clean ? 0 : 6,
    duplicates: duplicateRows,
    titlesRepaired: 0,
    ...issues,
    importedMedia: clean ? 0 : 9,
    dryRun,
    ...(dryRun ? {} : { importBatchId: "batch_new" }),
    matchedRows: totalRows - unmatchedRows - ambiguousRows,
    unmatchedRows,
    ambiguousRows,
    duplicateRows,
    invalidRows,
    expectedImportedCount,
  };
}

/**
 * Stands in for the server's render of an email draft.
 *
 * Deliberately not the real renderer — buildReviewRequestEmail is server-only and pulls in the
 * mail pipeline. What the rebuilt screen is tested for is that it posts the draft, shows what
 * comes back in a sandboxed frame, and pauses on invalid drafts; the renderer itself has its
 * own tests. The subject and heading are echoed so a test can see the draft arrive.
 */
export function emailPreviewHtml(subject: string, heading: string, theme: string) {
  const background = theme === "dark" ? "#1e1f1c" : "#ffffff";
  const color = theme === "dark" ? "#f1f0ec" : "#1e1f1c";
  const escape = (value: string) => value.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
  return `<!doctype html><html><body style="margin:0;background:${background};color:${color};font-family:Helvetica,Arial,sans-serif">
<p data-preview-subject>${escape(subject)}</p><h1 data-preview-heading>${escape(heading)}</h1>
<p data-preview-theme>${escape(theme)}</p></body></html>`;
}

// --------------------------------------------------------------------- Product Reviews editor

export function productReviewsEditorData({ free = false, withReviews = true } = {}) {
  return {
    settings: { ...DEFAULT_PRODUCT_REVIEWS_SETTINGS },
    canUseAdvancedLayout: !free,
    preview: withReviews
      ? {
          productName: "Stoneware Mug",
          summary: { averageRating: 4.6, totalReviews: 5, ratingCounts: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 4 } },
          reviews: [
            {
              id: "r1", reviewerName: "Amelia Reyes", verifiedPurchase: true, rating: 5, title: "Exactly as described",
              content: "Heavier than it looks, in a good way. The glaze is lovely in person.", createdAt: "2026-11-20T00:00:00.000Z",
              reply: null, repliedAt: null, helpfulCount: 4, notHelpfulCount: 0, myVote: null,
              media: [{ id: "m1", type: "IMAGE", url: "/preview-media/one.svg", thumbnailUrl: "/preview-media/one.svg" }],
            },
            {
              id: "r2", reviewerName: "Jonas P.", verifiedPurchase: false, rating: 3, title: "Good, a little small",
              content: "Holds a regular coffee, not a large one.", createdAt: "2026-11-02T00:00:00.000Z",
              reply: "Thank you — a larger size is on its way.", repliedAt: "2026-11-03T00:00:00.000Z", helpfulCount: 1, notHelpfulCount: 0, myVote: null, media: [],
            },
          ],
          gallery: [
            { id: "m1", reviewId: "r1", type: "IMAGE", url: "/preview-media/one.svg", thumbnailUrl: "/preview-media/one.svg" },
            { id: "m2", reviewId: "r1", type: "IMAGE", url: "/preview-media/two.svg", thumbnailUrl: "/preview-media/two.svg" },
          ],
          aiSummary: null,
        }
      : null,
  };
}
