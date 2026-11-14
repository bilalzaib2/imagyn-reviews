// Facts about review requests that both renderings of /app/requests have to agree on.
//
// While the redesign runs, the route renders either RequestsScreen or the screen that shipped,
// chosen per store by the feature flag. Anything they could disagree about — which statuses
// exist, which actions a status permits, how an order number is written — lives here, so the
// two cannot drift. Presentation is the only thing that differs between them, which is the
// entire point of the flag.
import type {
  ReviewRequestDateFilter,
  ReviewRequestSortBy,
  ReviewRequestSortDir,
  ReviewRequestStatus,
} from "../../services/review-request.server";

/** The loader's page size. Changing it here changes the page size on both screens. */
export const REQUESTS_PAGE_SIZE = 10;

/**
 * One leading "#", whatever the source supplied.
 *
 * Order numbers reach this table from two places and they do not agree. A merchant typing one
 * into the manual form writes "1040"; Shopify's fulfillment webhook stores `fulfillment.name`,
 * which already carries its own "#". The column prefixed unconditionally, so every
 * automatically-created request rendered "##1040" — and those are the majority of requests once
 * order automation is on.
 */
export function formatOrderNumber(orderNumber: string | null): string {
  const trimmed = orderNumber?.trim();
  if (!trimmed) return "—";
  return `#${trimmed.replace(/^#+/, "")}`;
}

export const DELAY_OPTIONS = [
  { label: "Immediately", value: "0" },
  { label: "1 day", value: "1" },
  { label: "3 days", value: "3" },
  { label: "7 days", value: "7" },
  { label: "14 days", value: "14" },
];

export const DATE_FILTER_OPTIONS: Array<{ label: string; value: ReviewRequestDateFilter }> = [
  { label: "All dates", value: "all" },
  { label: "Today", value: "today" },
  { label: "Next 7 days", value: "next7" },
  { label: "Next 30 days", value: "next30" },
  { label: "Past 30 days", value: "past30" },
];

export const STATUS_FILTER_OPTIONS: Array<{ label: string; value: string }> = [
  { label: "All statuses", value: "" },
  { label: "Pending", value: "pending" },
  { label: "Scheduled", value: "scheduled" },
  { label: "Sending", value: "sending" },
  { label: "Sent", value: "sent" },
  { label: "Delivered", value: "delivered" },
  { label: "Opened", value: "opened" },
  { label: "Clicked", value: "clicked" },
  { label: "Completed", value: "completed" },
  { label: "Failed", value: "failed" },
  { label: "Cancelled", value: "cancelled" },
];

export const SORT_OPTIONS: Array<{ label: string; value: `${ReviewRequestSortBy}:${ReviewRequestSortDir}` }> = [
  { label: "Newest first", value: "createdAt:desc" },
  { label: "Oldest first", value: "createdAt:asc" },
  { label: "Schedule date (soonest)", value: "scheduledFor:asc" },
  { label: "Schedule date (latest)", value: "scheduledFor:desc" },
  { label: "Customer name (A–Z)", value: "name:asc" },
  { label: "Status", value: "status:asc" },
];

export type RequestAction = "edit" | "reschedule" | "resend" | "cancel" | "delete";

/**
 * Mirrors review-request.server.ts's own guards exactly — resendRequest and cancelRequest both
 * reject an already-completed request, and cancelRequest is a no-op on an already-cancelled
 * one. The backend remains the real enforcement; this only keeps the UI from offering an action
 * it already knows will be rejected or would do nothing.
 */
export function getAvailableActions(status: ReviewRequestStatus): RequestAction[] {
  if (status === "completed") {
    // Already has its review — nothing to edit, reschedule, resend, or cancel.
    return ["delete"];
  }
  if (status === "cancelled") {
    // "cancel" itself is redundant here; everything else, including reviving it with a resend,
    // is still a legitimate action.
    return ["edit", "reschedule", "resend", "delete"];
  }
  return ["edit", "reschedule", "resend", "cancel", "delete"];
}

/**
 * bulkSend is `resendRequest(sendNow: true)` underneath — the same guard as a single-row
 * Resend. Deriving eligibility from getAvailableActions rather than from a second hardcoded
 * status list is what stops the bulk toolbar drifting out of sync with the real backend rule.
 */
export const isEligibleForSend = (status: ReviewRequestStatus) =>
  getAvailableActions(status).includes("resend");

/** The label shown for a request that has no product attached. */
export const GENERAL_REQUEST_LABEL = "General request";

/** Where the request came from: Shopify's fulfillment webhook, or a merchant. */
export const requestTriggerLabel = (source: string | null) =>
  source === "order" ? "Automatic" : "Manual";
