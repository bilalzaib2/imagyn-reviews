import { useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useLocation } from "react-router";

import { RequestStatusBadge } from "./RequestStatusBadge";
import { RequestLifecycleTimeline } from "./RequestLifecycleTimeline";
import { useOverlay } from "../ui/useOverlay";
import {
  DELAY_OPTIONS,
  GENERAL_REQUEST_LABEL,
  formatOrderNumber,
  getAvailableActions,
  requestTriggerLabel,
} from "./requestsScreen.shared";
import type { ReviewRequestRecord } from "../../services/review-request.server";
import styles from "../../styles/app.requests.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

const formatDateTime = (value: Date | string | null) => {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
};

interface Props {
  request: ReviewRequestRecord;
  products: Array<{ id: string; name: string; storeId: string }>;
  customers: Array<{ name: string | null; email: string | null }>;
  isMutating: boolean;
  canUseEmailReminders: boolean;
  onClose: () => void;
  onSubmit: (fields: Record<string, string | string[] | undefined>) => void;
  onConfirm: (intent: "cancel" | "delete", request: ReviewRequestRecord) => void;
}

/**
 * Everything known about one request, and everything that can still be done to it.
 *
 * Docked beside the table on a wide screen and a drawer below that, matching the Reviews
 * workspace so a merchant moving between the two meets the same shape.
 */
export function RequestDetailPanel({
  request,
  products,
  customers,
  isMutating,
  canUseEmailReminders,
  onClose,
  onSubmit,
  onConfirm,
}: Props) {
  const location = useLocation();
  const editModal = useOverlay("requests-edit-modal");

  const available = useMemo(() => getAvailableActions(request.status), [request.status]);

  const [mode, setMode] = useState<"edit" | "reschedule">("edit");
  const [customer, setCustomer] = useState("");
  const [productId, setProductId] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [delayDays, setDelayDays] = useState("3");

  // Reset the form whenever the panel moves to another request, so a half-typed edit never
  // carries over onto someone else's request.
  useEffect(() => {
    setCustomer(`${request.name ?? ""}||${request.email ?? ""}`);
    setProductId(request.product?.id ?? "");
    setOrderNumber(request.orderNumber ?? "");
    setCustomMessage(request.customMessage ?? "");
    setDelayDays(String(request.delayDays ?? 3));
  }, [request.id, request.name, request.email, request.product?.id, request.orderNumber, request.customMessage, request.delayDays]);

  const openForm = (next: "edit" | "reschedule") => {
    setMode(next);
    editModal.show();
  };

  const submitForm = () => {
    if (mode === "reschedule") {
      onSubmit({ _intent: "reschedule", requestId: request.id, delayDays });
      return;
    }
    onSubmit({
      _intent: "edit",
      requestId: request.id,
      customer,
      productId,
      orderNumber,
      delayDays,
      customMessage,
    });
  };

  const [, customerEmail] = customer.split("||");
  const canSaveEdit = mode === "reschedule" || Boolean(customerEmail && productId);

  const productHref = request.product ? `/app/products/${request.product.id}${appContextSearch(location.search)}` : null;

  return (
    <>
      <aside className={styles.detailPanel} aria-label="Request details">
        <div className={styles.detailHeader}>
          <div className={styles.detailTop}>
            <div className={styles.badgeRow}>
              <RequestStatusBadge status={request.status} />
              <s-badge>{requestTriggerLabel(request.source)}</s-badge>
            </div>
            <s-button
              variant="tertiary"
              icon="x"
              accessibilityLabel="Close request details"
              onClick={onClose}
            />
          </div>
          <h2 className={styles.detailTitle}>{request.name ?? "Unnamed customer"}</h2>
        </div>

        {/* Under the title, not at the bottom: at the bottom these were below the fold on any admin
            window under ~1,000px tall. Same change, same reason, as the review panel. */}
        <div className={styles.detailFooter}>
          {available.includes("resend") ? (
            <s-button
              variant="primary"
              {...(isMutating ? { disabled: true } : {})}
              onClick={() => onSubmit({ _intent: "resend", requestId: request.id })}
            >
              Send now
            </s-button>
          ) : null}
          {available.includes("reschedule") ? (
            <s-button variant="secondary" {...(isMutating ? { disabled: true } : {})} onClick={() => openForm("reschedule")}>
              Reschedule
            </s-button>
          ) : null}
          {available.includes("edit") ? (
            <s-button variant="secondary" {...(isMutating ? { disabled: true } : {})} onClick={() => openForm("edit")}>
              Edit
            </s-button>
          ) : null}
          {available.includes("cancel") ? (
            <s-button variant="tertiary" {...(isMutating ? { disabled: true } : {})} onClick={() => onConfirm("cancel", request)}>
              Cancel
            </s-button>
          ) : null}
          {available.includes("delete") ? (
            <s-button
              variant="tertiary"
              tone="critical"
              {...(isMutating ? { disabled: true } : {})}
              onClick={() => onConfirm("delete", request)}
            >
              Delete
            </s-button>
          ) : null}
        </div>
        <div className={styles.detailBody}>
          <dl className={styles.metaGrid}>
            <div className={styles.metaRow}>
              <dt className={styles.metaLabel}>Email</dt>
              <dd className={styles.metaValue}>{request.email ?? "—"}</dd>
            </div>
            <div className={styles.metaRow}>
              <dt className={styles.metaLabel}>Product</dt>
              <dd className={styles.metaValue}>
                {/* A request exists because of a product; from here that product's own page is
                    one click away rather than a search on another screen. */}
                {productHref ? (
                  <RouterLink className={styles.productLink} to={productHref}>
                    {request.product?.name ?? GENERAL_REQUEST_LABEL}
                  </RouterLink>
                ) : (
                  GENERAL_REQUEST_LABEL
                )}
              </dd>
            </div>
            <div className={styles.metaRow}>
              <dt className={styles.metaLabel}>Order</dt>
              <dd className={styles.metaValue}>{formatOrderNumber(request.orderNumber)}</dd>
            </div>
          </dl>

          <section className={styles.detailSection} aria-labelledby="request-lifecycle-heading">
            <h3 className={styles.detailSectionTitle} id="request-lifecycle-heading">
              Lifecycle
            </h3>
            <RequestLifecycleTimeline status={request.status} />
            {request.status === "failed" ? (
              <p className={styles.detailNote}>
                Failed after {request.sendAttempts} attempt{request.sendAttempts === 1 ? "" : "s"}.
              </p>
            ) : null}
          </section>

          <section className={styles.detailSection} aria-labelledby="request-schedule-heading">
            <h3 className={styles.detailSectionTitle} id="request-schedule-heading">
              Schedule
            </h3>
            <dl className={styles.scheduleGrid}>
              <div className={styles.scheduleItem}>
                <dt className={styles.metaLabel}>Scheduled</dt>
                <dd className={styles.metaValue}>{formatDateTime(request.scheduledFor)}</dd>
              </div>
              <div className={styles.scheduleItem}>
                <dt className={styles.metaLabel}>Sent</dt>
                <dd className={styles.metaValue}>{formatDateTime(request.sentAt)}</dd>
              </div>
              <div className={styles.scheduleItem}>
                {/* One column backs both signals — see review-request.server.ts's
                    markRequestOpened / markRequestClicked. This store has no separate
                    clickedAt, so the label says both rather than implying only one happened. */}
                <dt className={styles.metaLabel}>Opened / clicked</dt>
                <dd className={styles.metaValue}>{formatDateTime(request.openedAt)}</dd>
              </div>
              <div className={styles.scheduleItem}>
                <dt className={styles.metaLabel}>Completed</dt>
                <dd className={styles.metaValue}>{formatDateTime(request.reviewedAt)}</dd>
              </div>
              <div className={styles.scheduleItem}>
                <dt className={styles.metaLabel}>Created</dt>
                <dd className={styles.metaValue}>{formatDateTime(request.createdAt)}</dd>
              </div>
            </dl>
          </section>

          <section className={styles.detailSection} aria-labelledby="request-reminders-heading">
            <h3 className={styles.detailSectionTitle} id="request-reminders-heading">
              Reminders
            </h3>
            {canUseEmailReminders ? (
              <dl className={styles.scheduleGrid}>
                <div className={styles.scheduleItem}>
                  <dt className={styles.metaLabel}>Reminder 1</dt>
                  <dd className={styles.metaValue}>{formatDateTime(request.reminder1SentAt)}</dd>
                </div>
                <div className={styles.scheduleItem}>
                  <dt className={styles.metaLabel}>Final reminder</dt>
                  <dd className={styles.metaValue}>{formatDateTime(request.reminderFinalSentAt)}</dd>
                </div>
              </dl>
            ) : (
              // Without Pro these two dates are always empty, and an empty date reads as
              // "it has not happened yet" rather than "it never will".
              <p className={styles.detailNote}>Reminders are off on this plan, so this request sends once.</p>
            )}
          </section>

          {request.customMessage ? (
            <section className={styles.detailSection} aria-labelledby="request-message-heading">
              <h3 className={styles.detailSectionTitle} id="request-message-heading">
                Custom message
              </h3>
              <p className={styles.detailQuote}>{request.customMessage}</p>
            </section>
          ) : null}
        </div>

        {/* Direct controls rather than a menu: s-menu renders only its s-button children and
            its items never reach the accessibility tree without the commandFor invoker API.
            The row wraps on a narrow panel, which beats a hidden action. */}
      </aside>

      <s-modal id="requests-edit-modal" heading={mode === "edit" ? "Edit request" : "Reschedule request"}>
        <div className={styles.formFields}>
          {mode === "edit" ? (
            <>
              <s-select
                label="Customer"
                value={customer}
                onChange={(event) => setCustomer((event.target as HTMLSelectElement).value)}
              >
                {/* The request's own customer is always offered, even when they are not in the
                    store's recent list, so opening Edit never silently clears the field. */}
                <s-option value={`${request.name ?? ""}||${request.email ?? ""}`}>
                  {request.email ? `${request.name ?? "Unnamed"} (${request.email})` : request.name ?? "Unnamed customer"}
                </s-option>
                {customers
                  .filter((option) => option.email && option.email !== request.email)
                  .map((option) => (
                    <s-option key={option.email ?? ""} value={`${option.name ?? ""}||${option.email ?? ""}`}>
                      {option.name ? `${option.name} (${option.email})` : option.email}
                    </s-option>
                  ))}
              </s-select>

              <s-select
                label="Product"
                value={productId}
                onChange={(event) => setProductId((event.target as HTMLSelectElement).value)}
              >
                <s-option value="">Choose a product</s-option>
                {products.map((product) => (
                  <s-option key={product.id} value={product.id}>
                    {product.name}
                  </s-option>
                ))}
              </s-select>

              <s-text-field
                label="Order number"
                value={orderNumber}
                onInput={(event) => setOrderNumber((event.target as HTMLInputElement).value)}
              />

              <s-text-area
                label="Custom message"
                value={customMessage}
                onInput={(event) => setCustomMessage((event.target as HTMLTextAreaElement).value)}
              />
            </>
          ) : (
            <s-paragraph>
              Rescheduling moves the send date for {request.name ?? "this customer"} and leaves everything else as it is.
            </s-paragraph>
          )}

          <s-select
            label="Send after"
            value={delayDays}
            onChange={(event) => setDelayDays((event.target as HTMLSelectElement).value)}
          >
            {DELAY_OPTIONS.map((option) => (
              <s-option key={option.value} value={option.value}>
                {option.label}
              </s-option>
            ))}
          </s-select>
        </div>

        <div className={styles.modalActions}>
          <s-button variant="secondary" onClick={() => editModal.hide()}>
            Cancel
          </s-button>
          <s-button
            variant="primary"
            {...(isMutating || !canSaveEdit ? { disabled: true } : {})}
            onClick={submitForm}
          >
            {mode === "edit" ? "Save changes" : "Reschedule"}
          </s-button>
        </div>
      </s-modal>
    </>
  );
}
