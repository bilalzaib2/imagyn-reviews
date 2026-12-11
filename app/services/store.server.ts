import type { WebReviewPolicy } from "./reviewVerification.shared";
import prisma from "../db.server";

function getShopName(shop: string) {
  return shop
    .replace(".myshopify.com", "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function getSlug(shop: string) {
  return shop.replace(".myshopify.com", "");
}

export async function getOrCreateStore(shop: string) {
  const slug = getSlug(shop);

  return prisma.store.upsert({
    where: {
      slug,
    },
    update: {
      domain: shop,
    },
    create: {
      name: getShopName(shop),
      slug,
      domain: shop,
    },
  });
}

export async function getStoreById(id: string) {
  return prisma.store.findUnique({
    where: {
      id,
    },
  });
}

export async function getStoreBySlug(slug: string) {
  return prisma.store.findUnique({
    where: {
      slug,
    },
  });
}

export async function updateStore(
  id: string,
  data: {
    name?: string;
    domain?: string | null;
  },
) {
  return prisma.store.update({
    where: {
      id,
    },
    data,
  });
}

// Order-lifecycle automation settings (app.settings.tsx) — read by
// webhooks.fulfillments.create.tsx to decide whether/how long to delay an auto-created
// Review Request. autoRequestTrigger stays a plain string (not an enum) so a future trigger
// type (e.g. "delivery") is a config addition here, not a schema change.
export async function updateAutoRequestSettings(
  id: string,
  data: {
    autoRequestEnabled: boolean;
    autoRequestDelayDays: number;
  },
) {
  return prisma.store.update({
    where: {
      id,
    },
    data: {
      autoRequestEnabled: data.autoRequestEnabled,
      autoRequestDelayDays: Math.max(data.autoRequestDelayDays, 0),
    },
  });
}

// Per-surface display controls for the two persisted AI summaries (ProductAiSummary,
// StoreAiSummary — see aiSummary.server.ts) — purely which surfaces show them, never a
// second summary and never a trigger to (re)generate one. Read by api.reviews.tsx (Product
// Reviews Widget), api.reviews.store.tsx (Store Reviews Widget), api.reviews.featured.tsx
// (Review Carousel), and reviewSite.server.ts (Public Review Site).
export async function updateAiSummaryDisplaySurfaces(
  id: string,
  data: {
    aiSummaryOnProductReviewsEnabled: boolean;
    aiSummaryOnStoreReviewsEnabled: boolean;
    aiSummaryOnCarouselEnabled: boolean;
    aiSummaryOnReviewSiteEnabled: boolean;
  },
) {
  return prisma.store.update({
    where: {
      id,
    },
    data,
  });
}

// Public IMAGYN Reviews Network participation (app.settings.seo.tsx). This writes one
// boolean and nothing else — no Review row is edited, unpublished or deleted when a merchant
// opts out, and opting back in restores visibility immediately because the public API simply
// re-includes the store on its next read.
//
// Development stores are excluded from the public network independently of this flag (see
// publicDiscovery.server.ts's PUBLIC_STORE), so enabling it on a dev store still publishes
// nothing.
export async function setPublicNetworkEnabled(id: string, enabled: boolean) {
  return prisma.store.update({
    where: { id },
    data: { publicNetworkEnabled: enabled },
    select: { id: true, publicNetworkEnabled: true },
  });
}

// Automatic Reminder Emails (app.settings.tsx). remindersEnabledAt is bumped forward only on
// an off->on transition — never on a resave while already on — so re-enabling after a period
// of being off starts the eligibility cutoff fresh rather than resurrecting whatever backlog
// accumulated while off (see reviewRequestScheduler.server.ts's runDueReminderSweep and
// Store.remindersEnabledAt's own schema comment for the safety rule this implements).
export async function updateReminderSettings(
  id: string,
  data: {
    reminderEmailsEnabled: boolean;
    // Optional so callers that only toggle enabled/disabled (unlikely now, kept for safety)
    // don't have to resend the current values — omitted fields are left untouched.
    reminder1DelayDays?: number;
    reminderFinalDelayDays?: number;
  },
) {
  const current = await prisma.store.findUnique({
    where: { id },
    select: { reminderEmailsEnabled: true },
  });

  const isNewlyEnabled = data.reminderEmailsEnabled && !current?.reminderEmailsEnabled;

  return prisma.store.update({
    where: {
      id,
    },
    data: {
      reminderEmailsEnabled: data.reminderEmailsEnabled,
      ...(isNewlyEnabled ? { remindersEnabledAt: new Date() } : {}),
      ...(data.reminder1DelayDays !== undefined ? { reminder1DelayDays: Math.max(data.reminder1DelayDays, 1) } : {}),
      ...(data.reminderFinalDelayDays !== undefined
        ? { reminderFinalDelayDays: Math.max(data.reminderFinalDelayDays, 1) }
        : {}),
    },
  });
}

// Shopify Billing state (app/services/billing/billing.server.ts) — this is the only place
// that writes these columns, so the cache's write path stays in one function regardless of
// which billing flow (plan selection, webhook, live reconciliation) triggered the update.
export async function updateBillingState(
  id: string,
  data: {
    plan: string;
    planStatus: string;
    shopifySubscriptionId?: string | null;
    trialEndsAt?: Date | null;
  },
) {
  return prisma.store.update({
    where: {
      id,
    },
    data,
  });
}

// Moderation Rules (see app/services/moderationRules.server.ts). bannedWords arrives here
// already newline-joined (Settings' textarea value) and is stored as-is — parsing into an
// array only happens on read, in moderationRules.server.ts's getModerationSettings.
export async function updateModerationSettings(
  id: string,
  data: {
    moderationRulesEnabled: boolean;
    moderationMinRating: number;
    moderationRequireVerified: boolean;
    moderationHoldLinks: boolean;
    moderationHoldProfanity: boolean;
    moderationBannedWords: string;
    moderationNotifyOnHold: boolean;
    moderationNotifyEmail: string | null;
    /** Omitted by a form that does not show it (the legacy screen), leaving it unchanged. */
    webReviewPolicy?: WebReviewPolicy;
    webReviewEmailConfirmation?: boolean;
  },
) {
  return prisma.store.update({
    where: {
      id,
    },
    data: {
      ...(data.webReviewPolicy !== undefined ? { webReviewPolicy: data.webReviewPolicy } : {}),
      ...(data.webReviewEmailConfirmation !== undefined ? { webReviewEmailConfirmation: data.webReviewEmailConfirmation } : {}),
      moderationRulesEnabled: data.moderationRulesEnabled,
      moderationMinRating: Math.min(Math.max(Math.round(data.moderationMinRating), 1), 5),
      moderationRequireVerified: data.moderationRequireVerified,
      moderationHoldLinks: data.moderationHoldLinks,
      moderationHoldProfanity: data.moderationHoldProfanity,
      moderationBannedWords: data.moderationBannedWords,
      moderationNotifyOnHold: data.moderationNotifyOnHold,
      moderationNotifyEmail: data.moderationNotifyOnHold ? data.moderationNotifyEmail?.trim() || null : null,
    },
  });
}

// New-review merchant notification (see reviewNotifications.server.ts). Its own updater
// rather than two more fields on updateModerationSettings above: the setting is independent
// of Moderation Rules (it fires whether or not they're enabled), and keeping the two apart
// means turning Moderation Rules off can never quietly clear this recipient. Mirrors that
// function's own convention of clearing the address when the toggle is off, so a disabled
// notification never leaves a stale inbox on the row.
export async function updateNewReviewNotificationSettings(
  id: string,
  data: {
    newReviewNotifyEnabled: boolean;
    newReviewNotifyEmail: string | null;
  },
) {
  return prisma.store.update({
    where: {
      id,
    },
    data: {
      newReviewNotifyEnabled: data.newReviewNotifyEnabled,
      newReviewNotifyEmail: data.newReviewNotifyEnabled ? data.newReviewNotifyEmail?.trim() || null : null,
    },
  });
}

export type ProductSyncStatus = "idle" | "running" | "completed" | "failed";

export interface ProductSyncState {
  status: ProductSyncStatus;
  total: number | null;
  synced: number;
  failed: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  error: string | null;
}

function toProductSyncStatus(value: string): ProductSyncStatus {
  return value === "running" || value === "completed" || value === "failed" ? value : "idle";
}

// Full-catalog product sync progress (see product.server.ts's syncAllProducts and
// productSync.server.ts's runProductSync) — read by the products page and its polling status
// route. Gating the Judge.me importer on this (only allow it once status is "completed") is
// planned but not yet wired up — out of scope for this pass, deliberately deferred.
export async function getProductSyncState(id: string): Promise<ProductSyncState> {
  const store = await prisma.store.findUnique({
    where: { id },
    select: {
      productSyncStatus: true,
      productSyncTotal: true,
      productSyncSynced: true,
      productSyncFailed: true,
      productSyncStartedAt: true,
      productSyncFinishedAt: true,
      productSyncError: true,
    },
  });

  return {
    status: toProductSyncStatus(store?.productSyncStatus ?? "idle"),
    total: store?.productSyncTotal ?? null,
    synced: store?.productSyncSynced ?? 0,
    failed: store?.productSyncFailed ?? 0,
    startedAt: store?.productSyncStartedAt ?? null,
    finishedAt: store?.productSyncFinishedAt ?? null,
    error: store?.productSyncError ?? null,
  };
}

// Resets counters to zero rather than leaving the previous run's numbers on screen while the
// new one ramps up — a merchant re-running sync should see 0/? immediately, not the old run's
// final count sitting there looking like live progress.
export async function startProductSync(id: string) {
  return prisma.store.update({
    where: { id },
    data: {
      productSyncStatus: "running",
      productSyncTotal: null,
      productSyncSynced: 0,
      productSyncFailed: 0,
      productSyncStartedAt: new Date(),
      productSyncFinishedAt: null,
      productSyncError: null,
    },
  });
}

// Called after every page of the Shopify pagination loop (see product.server.ts's
// syncAllProducts) — each call is a small, independent write rather than one held-open
// transaction for the whole sync, since a sync can run for minutes across tens of thousands of
// products and the polling status route needs to see progress as it happens, not just at the
// end.
export async function updateProductSyncProgress(
  id: string,
  data: { synced: number; failed: number; total: number | null },
) {
  return prisma.store.update({
    where: { id },
    data: {
      productSyncSynced: data.synced,
      productSyncFailed: data.failed,
      productSyncTotal: data.total,
    },
  });
}

export async function finishProductSync(id: string, data: { status: "completed" | "failed"; error: string | null }) {
  return prisma.store.update({
    where: { id },
    data: {
      productSyncStatus: data.status,
      productSyncFinishedAt: new Date(),
      productSyncError: data.error,
    },
  });
}

/** Persists the synced shop.contactEmail and advances its staleness marker. Stores null too —
 *  a merchant who cleared the field in Shopify must stop having the old value used. */
export async function setShopContactEmail(id: string, contactEmail: string | null, syncedAt: Date = new Date()) {
  return prisma.store.update({
    where: { id },
    data: { contactEmail, contactEmailSyncedAt: syncedAt },
  });
}

// Companion of setShopContactEmail above, for the Shopify brand logo (see
// shopBrandLogo.server.ts). Writes null deliberately: a merchant who removed their Shopify logo
// must stop having the stale one rendered, and the timestamp has to advance either way or every
// page load re-queries Shopify.
export async function setShopBrandLogo(id: string, shopBrandLogoUrl: string | null, syncedAt: Date = new Date()) {
  return prisma.store.update({
    where: { id },
    data: { shopBrandLogoUrl, shopBrandLogoSyncedAt: syncedAt },
  });
}

export async function setDevelopmentStoreFlag(id: string, isDevelopmentStore: boolean) {
  return prisma.store.update({
    where: {
      id,
    },
    data: {
      isDevelopmentStore,
    },
  });
}

export async function deleteStore(id: string) {
  return prisma.store.delete({
    where: {
      id,
    },
  });
}

/**
 * Branded Email Sender Identity — the display name customers see for review requests and
 * reminders (Pro; see emailSenderIdentity.server.ts).
 *
 * Stores only the display name. There is no merchant From address to persist: that stays on
 * the platform's verified sending domain for every plan.
 *
 * Entitlement is deliberately NOT checked here. This is the persistence layer, and the
 * enforcement that matters happens where the value is used — resolveSenderIdentity ignores a
 * saved name for an unentitled store at send time. Keeping the write unconditional is what
 * lets a downgraded merchant's configuration survive for a later upgrade instead of being
 * erased; the route still refuses the write for a Free store so the UI cannot be used to set
 * one in the first place.
 */
export async function updateEmailSenderName(id: string, emailSenderName: string | null) {
  return prisma.store.update({
    where: { id },
    data: { emailSenderName },
  });
}

/**
 * Shared Email Branding — the store-wide logo pair inherited by every customer-facing
 * review email template that has not explicitly overridden it (emailBranding.shared.ts).
 *
 * Writing both fields together, with null meaning "removed", is what makes removal
 * propagate: a template on the shared source immediately falls back to the clean text brand
 * header rather than holding a stale URL of its own.
 *
 * No entitlement check here — this is persistence. Email branding is deliberately available
 * on every plan (only the SENDER NAME and the "Powered by" removal are Pro), so the route
 * does not gate it either.
 */
export async function updateEmailBrandingLogos(
  id: string,
  data: { emailLogoUrl: string | null; emailLogoDarkUrl: string | null },
) {
  return prisma.store.update({
    where: { id },
    data: { emailLogoUrl: data.emailLogoUrl, emailLogoDarkUrl: data.emailLogoDarkUrl },
  });
}
