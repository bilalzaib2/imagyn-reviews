import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useFetcher, useLocation, useNavigation, useRevalidator, useSearchParams } from "react-router";

import { Table, type TableColumn } from "../ui/Table";
import { WorkspaceTabs } from "../ui/WorkspaceTabs";
import { REVIEW_WORKSPACE_TABS } from "../ui/reviewWorkspaceTabs";
import { RequestStatusBadge } from "./RequestStatusBadge";
import { RequestDetailPanel } from "./RequestDetailPanel";
import { SendRequestModal, type CsvResult } from "./SendRequestModal";
import { useOverlay } from "../ui/useOverlay";
import { showToast } from "../ui/toast";
import {
  DATE_FILTER_OPTIONS,
  DELAY_OPTIONS,
  GENERAL_REQUEST_LABEL,
  REQUESTS_PAGE_SIZE,
  SORT_OPTIONS,
  STATUS_FILTER_OPTIONS,
  formatOrderNumber,
  isEligibleForSend,
  requestTriggerLabel,
} from "./requestsScreen.shared";
import type { ReviewRequestRecord } from "../../services/review-request.server";
import styles from "../../styles/app.requests.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

/** What the route's loader hands this screen. Mirrored from app.requests.tsx. */
export interface RequestsScreenData {
  requests: ReviewRequestRecord[];
  customers: Array<{ name: string | null; email: string | null }>;
  products: Array<{ id: string; name: string; storeId: string }>;
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  status: string;
  dateFilter: string;
  sortBy: string;
  sortDir: string;
  error: string | null;
  canUseEmailReminders: boolean;
}

/**
 * A field is a list when the action reads it with `getAll` — bulkSend and bulkCancel both do.
 * Joining those ids into one comma-separated string instead would post a single id of
 * "req_1,req_2,req_3", and the action would look for a request by that name and cancel nothing.
 */
type MutationFields = Record<string, string | string[] | undefined>;

const formatDate = (value: Date | string | null) => {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
};

const formatCount = (value: number) => new Intl.NumberFormat("en").format(value);

/** Whether a CSV reply says something the merchant has not seen yet. */
const hasUnreadIssues = (result?: CsvResult) =>
  Boolean(result && (result.missingProducts.length > 0 || result.errors.length > 0));

export function RequestsScreen({ data }: { data: RequestsScreenData }) {
  const {
    requests,
    customers,
    products,
    totalCount,
    page,
    search,
    status,
    dateFilter,
    sortBy,
    sortDir,
    error,
    canUseEmailReminders,
  } = data;

  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const fetcher = useFetcher<{
    ok: boolean;
    message?: string;
    error?: string;
    intent?: string;
    /** Only create-from-csv returns one; the send modal reports it per row. */
    csvResult?: CsvResult;
  }>();

  const sendOverlay = useOverlay("requests-send-modal");
  const [sendOpened, setSendOpened] = useState(false);
  const sendModal = useMemo(
    () => ({
      show: () => {
        setSendOpened(true);
        sendOverlay.show();
      },
      hide: sendOverlay.hide,
    }),
    [sendOverlay],
  );
  const confirmModal = useOverlay("requests-confirm-modal");
  // The edit form is drawn by the detail panel, but the result of submitting it arrives here.
  // Without this the modal stayed open over its own success banner after a save, and the
  // merchant had to dismiss it by hand. useOverlay is a DOM lookup by id, so owning the handle
  // in both places is not two sources of truth — it is one element, closed from wherever the
  // answer lands.
  const editModal = useOverlay("requests-edit-modal");

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [searchValue, setSearchValue] = useState(search);
  const [inlineResult, setInlineResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmPrompt, setConfirmPrompt] = useState<{ intent: "cancel" | "delete"; request: ReviewRequestRecord } | null>(
    null,
  );

  const isMutating = fetcher.state !== "idle";
  // A filter change is a real navigation now, so the queue can say it is busy.
  const isLoading = navigation.state === "loading" || revalidator.state === "loading";

  const selectedRequest = useMemo(
    () => requests.find((request) => request.id === selectedRequestId) ?? null,
    [requests, selectedRequestId],
  );

  const totalPages = Math.max(1, Math.ceil(totalCount / REQUESTS_PAGE_SIZE));
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * REQUESTS_PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * REQUESTS_PAGE_SIZE, totalCount);

  const sendEligibleIds = useMemo(
    () => requests.filter((request) => selectedIds.includes(request.id) && isEligibleForSend(request.status)).map((r) => r.id),
    [requests, selectedIds],
  );

  /**
   * Filters live in the URL, as the loader has always read them.
   *
   * The screen that shipped changed them with `dataFetcher.load()`, which refreshes the table
   * without touching the address bar — so a filtered queue could not be bookmarked, shared or
   * returned to with the browser's Back button, and a reload silently dropped it. The loader
   * already parses every one of these from the query string, so moving to real navigation adds
   * no server work and makes `/app/requests?status=failed` behave the same whether it was typed
   * or clicked.
   */
  const updateQuery = (next: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === "") params.delete(key);
      else params.set(key, value);
    }
    if (!("page" in next)) params.delete("page");
    setSearchParams(params, { preventScrollReset: true });
  };

  /**
   * Clearing has to touch the input as well as the URL.
   *
   * The box is a controlled value of its own so that typing does not navigate on every
   * keystroke, and it only follows the loader when the loader's value changes. Dropping
   * `search` from the query alone left the merchant looking at their old search term in a box
   * that was no longer filtering anything.
   */
  const clearFilters = () => {
    setSearchValue("");
    updateQuery({ status: null, dateFilter: null, sort: null, search: null, page: null });
  };

  const submitAction = (fields: MutationFields) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      for (const entry of Array.isArray(value) ? value : [value]) body.append(key, entry);
    }
    fetcher.submit(body, { method: "post" });
  };

  // Debounced search, so typing does not navigate on every keystroke.
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchValue === search) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => updateQuery({ search: searchValue.trim() || null, page: null }), 300);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchValue]);

  useEffect(() => {
    setSearchValue(search);
  }, [search]);

  // A selection that survived a filter change would act on rows no longer on screen.
  useEffect(() => {
    setSelectedIds([]);
  }, [status, dateFilter, sortBy, sortDir, search, page]);

  useEffect(() => {
    if (selectedRequestId && !requests.some((request) => request.id === selectedRequestId)) {
      setSelectedRequestId(null);
    }
  }, [requests, selectedRequestId]);

  // One place reports every mutation: a toast in the admin, an inline banner in the harness
  // and anywhere else App Bridge is not there to catch it.
  useEffect(() => {
    const result = fetcher.data;
    if (!result || fetcher.state !== "idle") return;

    const text = result.ok ? result.message || "Done." : result.error || "That did not work.";
    if (!showToast(text, { isError: !result.ok })) setInlineResult({ ok: result.ok, text });

    if (result.ok) {
      setSelectedIds([]);
      setConfirmPrompt(null);
      confirmModal.hide();
      editModal.hide();

      // The send modal closes on an unambiguous success, and stays open when the reply carries
      // something the merchant still has to read. A CSV import is the case that matters: its
      // per-row report of unmatched products and unreadable rows is drawn inside this modal,
      // so closing it on "3 requests scheduled" threw away the only account of where the other
      // nine rows went.
      if (!hasUnreadIssues(result.csvResult)) sendModal.hide();

      revalidator.revalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.data, fetcher.state]);

  // Escape closes the drawer. Bound to the document because focus is usually still on the row
  // the merchant arrowed to, not inside the panel. Same model as the Reviews workspace: a
  // merchant who learns to triage a queue on one of them should not find it missing on the
  // other.
  useEffect(() => {
    if (!selectedRequestId) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setSelectedRequestId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedRequestId]);

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (requests.length === 0) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

    event.preventDefault();
    const currentIndex = requests.findIndex((request) => request.id === selectedRequestId);
    const safeIndex = currentIndex < 0 ? 0 : currentIndex;
    const nextIndex =
      event.key === "ArrowDown"
        ? Math.min(safeIndex + 1, requests.length - 1)
        : Math.max(safeIndex - 1, 0);

    setSelectedRequestId(requests[nextIndex].id);
  };

  const openConfirm = (intent: "cancel" | "delete", request: ReviewRequestRecord) => {
    setConfirmPrompt({ intent, request });
    confirmModal.show();
  };

  // Percentages, not minmax(): Table uses `table-layout: fixed` and puts these straight on the
  // <th> as a CSS width, where a grid function is not a valid value and is silently dropped —
  // leaving every column the same width, which is what made the customer's name truncate while
  // Trigger had room to spare.
  //
  // They sum to 96, not 100: the selection checkbox takes a column of its own that declares no
  // width, and leaving it nothing to take meant the date columns wrapped "Nov 10, 2026" onto
  // two lines and made those rows taller than the rest.
  const columns: TableColumn<ReviewRequestRecord>[] = [
    {
      key: "customer",
      header: "Customer",
      // No width, deliberately: the one auto column absorbs whatever the hidden columns free.
      // With every column sized, a fixed-layout table handed that space to the checkbox column
      // instead — found in the real admin at phone width, where it took 325px and left the
      // customer's name truncated to "Redact…" in 86px. Reviews' text column works the same way.
      render: (request) => (
        <div className={styles.customerCell}>
          <span className={styles.customerName}>{request.name ?? "Unnamed customer"}</span>
          {request.email ? <span className={styles.customerEmail}>{request.email}</span> : null}
          {/* Below the column-shedding threshold these two have nowhere else to appear, so
              they move in here rather than being dropped with their columns. */}
          <span className={styles.rowMeta}>
            <RequestStatusBadge status={request.status} />
            <span className={styles.rowMetaDate}>{formatDate(request.scheduledFor)}</span>
          </span>
        </div>
      ),
    },
    {
      key: "order",
      header: "Order",
      width: "8%",
      hideOnCramped: true,
      render: (request) => <span className={styles.tdMono}>{formatOrderNumber(request.orderNumber)}</span>,
    },
    {
      key: "product",
      header: "Product",
      width: "18%",
      hideOnCramped: true,
      // The detail beside it names the product too, so this is the first column to go.
      render: (request) => <span className={styles.ellipsis}>{request.product?.name ?? GENERAL_REQUEST_LABEL}</span>,
    },
    {
      key: "trigger",
      header: "Trigger",
      width: "9%",
      hideOnNarrow: true,
      render: (request) => <span className={styles.tdMuted}>{requestTriggerLabel(request.source)}</span>,
    },
    {
      key: "scheduled",
      header: "Scheduled",
      width: "14%",
      hideOnNarrow: true,
      render: (request) => <span className={styles.tdDate}>{formatDate(request.scheduledFor)}</span>,
    },
    {
      key: "status",
      header: "Status",
      width: "12%",
      hideOnNarrow: true,
      render: (request) => <RequestStatusBadge status={request.status} />,
    },
    {
      key: "review",
      header: "Reviewed",
      width: "14%",
      hideOnCramped: true,
      // The date alone. "Reviewed Nov 7, 2026" wrapped to two lines in this width and made
      // every completed row taller than the rest of the queue for no added meaning.
      render: (request) => (
        <span className={styles.tdDate}>{request.reviewedAt ? formatDate(request.reviewedAt) : "—"}</span>
      ),
    },
  ];

  const toggleSelection = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));

  const toggleSelectAll = () =>
    setSelectedIds((prev) => (prev.length === requests.length ? [] : requests.map((request) => request.id)));

  const hasRows = requests.length > 0;
  const showSplit = Boolean(selectedRequest);

  return (
    <>
      <s-page heading="Review requests" inlineSize="large">
        {/* Page actions sit in the content rather than in s-page's header: in the polaris-2.js
            build this app loads, s-page renders only `accessory`, `supplementalStart`, `aside`
            and a default slot. See docs/REDESIGN_ROLLOUT.md. */}
        <div className={styles.pageIntro}>
          <s-paragraph color="subdued">
            Ask customers who actually bought something to review it, and follow what happened to each ask.
          </s-paragraph>
          <div className={styles.pageActions}>
            {/* Direct controls, not a menu: s-menu renders only its s-button children and its
                items never reach the accessibility tree without the commandFor invoker API, so
                an action a merchant needs cannot sit behind it. */}
            <s-button variant="secondary" href={`/app/settings/requests${appContextSearch(location.search)}`}>
              Automation
            </s-button>
            <s-button variant="secondary" href={`/app/email-studio${appContextSearch(location.search)}`}>
              Email templates
            </s-button>
            <s-button
              variant="primary"
              {...(products.length === 0 || isMutating ? { disabled: true } : {})}
              onClick={() => sendModal.show()}
            >
              Send request
            </s-button>
          </div>
        </div>

        {inlineResult ? (
          <s-banner tone={inlineResult.ok ? "success" : "critical"}>{inlineResult.text}</s-banner>
        ) : null}

        {!canUseEmailReminders ? (
          <s-banner tone="info" heading="Automatic reminders are a Pro feature">
            <s-paragraph>
              Requests on this plan send once and stop. Pro follows up on day 3 and day 7 for anyone who has not
              reviewed yet.
            </s-paragraph>
            {/* An app-owned row, not slot="primaryAction": a slot this build does not render
                would drop the button into the body looking almost right. */}
            <div className={styles.bannerActions}>
              <s-button variant="secondary" href={`/app/billing${appContextSearch(location.search)}`}>
                Upgrade to Pro
              </s-button>
            </div>
          </s-banner>
        ) : null}

        <WorkspaceTabs
          tabs={REVIEW_WORKSPACE_TABS}
          currentPath={location.pathname}
          search={appContextSearch(location.search)}
          ariaLabel="Reviews workspace"
        />

        <s-section>
          <div className={styles.toolbar}>
            <div className={styles.searchField}>
              <s-search-field
                label="Search requests"
                labelAccessibilityVisibility="exclusive"
                placeholder="Search customer, email, order number, or product"
                value={searchValue}
                onInput={(event) => setSearchValue((event.target as HTMLInputElement).value)}
              />
            </div>

            <div className={styles.toolbarRight}>
              <s-button id="requests-filters-button" commandFor="requests-filters-menu" command="--show" variant="secondary">
                Filters
              </s-button>
              <s-popover id="requests-filters-menu">
                <div className={styles.filterPanel}>
                  <s-select
                    label="Status"
                    value={status}
                    onChange={(event) => updateQuery({ status: (event.target as HTMLSelectElement).value, page: null })}
                  >
                    {STATUS_FILTER_OPTIONS.map((option) => (
                      <s-option key={option.value || "all"} value={option.value}>
                        {option.label}
                      </s-option>
                    ))}
                  </s-select>

                  <s-select
                    label="Date"
                    value={dateFilter}
                    onChange={(event) =>
                      updateQuery({ dateFilter: (event.target as HTMLSelectElement).value, page: null })
                    }
                  >
                    {DATE_FILTER_OPTIONS.map((option) => (
                      <s-option key={option.value} value={option.value}>
                        {option.label}
                      </s-option>
                    ))}
                  </s-select>

                  <s-select
                    label="Sort"
                    value={`${sortBy}:${sortDir}`}
                    onChange={(event) => updateQuery({ sort: (event.target as HTMLSelectElement).value, page: null })}
                  >
                    {SORT_OPTIONS.map((option) => (
                      <s-option key={option.value} value={option.value}>
                        {option.label}
                      </s-option>
                    ))}
                  </s-select>

                  <div className={styles.filterActions}>
                    <s-button variant="tertiary" onClick={clearFilters}>
                      Clear filters
                    </s-button>
                  </div>
                </div>
              </s-popover>
            </div>
          </div>

          <p className={styles.loadingStatus} role="status" aria-live="polite">
            {isLoading ? "Refreshing requests…" : ""}
          </p>

          <div className={styles.resultsBar}>
            {selectedIds.length > 0 ? (
              <div className={styles.bulkBar}>
                <span className={styles.selectionCount}>{formatCount(selectedIds.length)} selected</span>
                {sendEligibleIds.length > 0 ? (
                  <s-button
                    variant={sendEligibleIds.length === selectedIds.length ? "primary" : "secondary"}
                    {...(isMutating ? { disabled: true } : {})}
                    onClick={() => submitAction({ _intent: "bulkSend", requestIds: sendEligibleIds })}
                  >
                    {sendEligibleIds.length === selectedIds.length
                      ? `Send now (${formatCount(sendEligibleIds.length)})`
                      : `Send now (${formatCount(sendEligibleIds.length)} eligible)`}
                  </s-button>
                ) : null}
                <s-button
                  variant="secondary"
                  {...(isMutating ? { disabled: true } : {})}
                  onClick={() => submitAction({ _intent: "bulkCancel", requestIds: selectedIds })}
                >
                  Cancel selected
                </s-button>
                <s-button variant="tertiary" onClick={() => setSelectedIds([])}>
                  Clear
                </s-button>
              </div>
            ) : (
              <p className={styles.resultsCount}>
                {/* Silent when the load failed: the counts come from the same query that did not
                    return, so a range here would be a number the app cannot stand behind. */}
                {error
                  ? ""
                  : totalCount === 0
                    ? // With a filter on, zero means "none match", not "none exist". Saying "No
                      // requests yet" above "No requests match these filters" told a merchant with
                      // 55 requests that they had none.
                      search || status || dateFilter !== "all"
                      ? "Nothing matches these filters."
                      : "No requests yet."
                    : `Showing ${formatCount(rangeStart)}–${formatCount(rangeEnd)} of ${formatCount(totalCount)} request${totalCount === 1 ? "" : "s"}`}
              </p>
            )}
          </div>

          <div className={`${styles.split} ${showSplit ? styles.splitWithDetail : ""}`}>
            {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- delegates
                ArrowUp/ArrowDown from the already-focusable rows below; never a focus target
                itself. */}
            <div className={styles.listColumn} onKeyDown={onListKeyDown}>
              {isLoading && !hasRows ? (
                <div className={styles.skeletonList} aria-hidden="true">
                  {Array.from({ length: 6 }, (_, index) => (
                    <div key={index} className={styles.skeletonRow} />
                  ))}
                </div>
              ) : error ? (
                <div className={styles.errorState} role="alert">
                  <h2 className={styles.errorStateTitle}>Unable to load requests</h2>
                  <p className={styles.errorStateText}>{error}</p>
                  {/* Revalidate, not reload: a reload of an embedded app costs the whole iframe
                      and the session handshake inside it. */}
                  <s-button variant="secondary" onClick={() => revalidator.revalidate()}>
                    Try again
                  </s-button>
                </div>
              ) : !hasRows ? (
                <div className={styles.emptyState}>
                  <h2 className={styles.emptyTitle}>
                    {search || status || dateFilter !== "all" ? "No requests match these filters" : "No review requests yet"}
                  </h2>
                  <p className={styles.emptyBody}>
                    {search || status || dateFilter !== "all"
                      ? "Try a broader date range or a different status."
                      : "Send one from a real Shopify order, and it will appear here with everything that happened to it."}
                  </p>
                  {search || status || dateFilter !== "all" ? (
                    <s-button variant="secondary" onClick={clearFilters}>
                      Clear filters
                    </s-button>
                  ) : (
                    <s-button
                      variant="primary"
                      {...(products.length === 0 ? { disabled: true } : {})}
                      onClick={() => sendModal.show()}
                    >
                      Send request
                    </s-button>
                  )}
                </div>
              ) : (
                <Table
                  rows={requests}
                  columns={columns}
                  getRowKey={(request) => request.id}
                  ariaLabel="Review requests"
                  activeRowKey={selectedRequestId}
                  onActivateRow={setSelectedRequestId}
                  selection={{
                    selectedKeys: selectedIds,
                    onToggleRow: toggleSelection,
                    onToggleAll: toggleSelectAll,
                    rowLabel: (request) => `Select the request for ${request.name ?? "an unnamed customer"}`,
                    allLabel: "Select every request on this page",
                    disabled: isMutating,
                  }}
                />
              )}

              {error || !hasRows ? null : (
                <div className={styles.pagination}>
                  <s-button
                    variant="tertiary"
                    {...(page <= 1 || isLoading || isMutating ? { disabled: true } : {})}
                    onClick={() => updateQuery({ page: String(page - 1) })}
                  >
                    Previous
                  </s-button>
                  <span className={styles.pageInfo}>
                    Page {formatCount(page)} of {formatCount(totalPages)}
                  </span>
                  <s-button
                    variant="tertiary"
                    {...(page >= totalPages || isLoading || isMutating ? { disabled: true } : {})}
                    onClick={() => updateQuery({ page: String(page + 1) })}
                  >
                    Next
                  </s-button>
                </div>
              )}
            </div>

            {selectedRequest ? (
              <>
                {/* The drawer's dismissal below 1200px, where the panel covers the table.
                    Hidden by CSS once the panel docks beside it. */}
                <button
                  type="button"
                  className={styles.scrim}
                  aria-label="Dismiss request details"
                  onClick={() => setSelectedRequestId(null)}
                />
                <RequestDetailPanel
                  request={selectedRequest}
                  products={products}
                  customers={customers}
                  isMutating={isMutating}
                  canUseEmailReminders={canUseEmailReminders}
                  onClose={() => setSelectedRequestId(null)}
                  onSubmit={submitAction}
                  onConfirm={openConfirm}
                />
              </>
            ) : null}
          </div>
        </s-section>
      </s-page>

      <SendRequestModal
        id="requests-send-modal"
        products={products}
        customers={customers}
        delayOptions={DELAY_OPTIONS}
        isMutating={isMutating}
        opened={sendOpened}
        csvResult={fetcher.data?.csvResult}
        onSubmit={submitAction}
      />

      <s-modal id="requests-confirm-modal" heading={confirmPrompt?.intent === "delete" ? "Delete request" : "Cancel request"}>
        <s-paragraph>
          {confirmPrompt?.intent === "delete"
            ? "This removes the request and its history. It cannot be undone."
            : "This stops the request from sending. You can send it again later from the same row."}
        </s-paragraph>
        <div className={styles.modalActions}>
          <s-button variant="secondary" onClick={() => confirmModal.hide()}>
            Keep it
          </s-button>
          <s-button
            variant="primary"
            tone="critical"
            {...(isMutating ? { disabled: true } : {})}
            onClick={() => {
              if (!confirmPrompt) return;
              submitAction({ _intent: confirmPrompt.intent, requestId: confirmPrompt.request.id });
            }}
          >
            {confirmPrompt?.intent === "delete" ? "Delete request" : "Cancel request"}
          </s-button>
        </div>
      </s-modal>
    </>
  );
}
