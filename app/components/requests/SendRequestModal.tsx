import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { useOverlay } from "../ui/useOverlay";
import styles from "../../styles/app.requests.next.module.css";

/**
 * Mirrors app.requests.orders.tsx's loader response — real Shopify order and line-item data,
 * each item annotated with the same duplicate checks the fulfillment webhook already applies.
 */
type OrderLineItem = {
  shopifyLineItemId: string;
  title: string;
  quantity: number;
  shopifyProductId: string | null;
  localProductId: string | null;
  localProductName: string | null;
  localProductImage: string | null;
  hasExistingReview: boolean;
  hasPendingRequest: boolean;
  hasSentRequest: boolean;
};

type OrderRow = {
  shopifyOrderId: string;
  orderNumber: string;
  processedAt: string | null;
  customerName: string | null;
  customerEmail: string | null;
  displayFulfillmentStatus: string | null;
  lineItems: OrderLineItem[];
};

type OrdersResponse =
  | { ok: true; orders: OrderRow[]; hasNextPage: boolean; endCursor: string | null; protectedCustomerDataLimited?: boolean }
  | { ok: false; error: string; reason?: "protected_customer_data" };

type Selection = {
  productId: string;
  shopifyOrderId: string;
  shopifyLineItemId: string;
  orderNumber: string;
  email: string;
  name: string;
};

type SendSource = "shopify-orders" | "individual" | "segment" | "csv";

/** How many offending rows to name before summarising the rest. */
const ISSUES_SHOWN = 5;

const SEND_SOURCES: Array<{ value: SendSource; label: string }> = [
  { value: "shopify-orders", label: "Shopify orders" },
  { value: "individual", label: "Individual customer" },
  { value: "segment", label: "Customer segment" },
  { value: "csv", label: "Upload CSV" },
];

const REVIEW_STATUS_OPTIONS = [
  { label: "All", value: "" },
  { label: "Eligible", value: "eligible" },
  { label: "Already requested", value: "requested" },
  { label: "Reviewed", value: "reviewed" },
];

const FULFILLMENT_OPTIONS = [
  { label: "All", value: "" },
  { label: "Fulfilled", value: "fulfilled" },
  { label: "Unfulfilled", value: "unfulfilled" },
];

type OrderFilters = {
  reviewStatus: string;
  fulfillmentStatus: string;
  productId: string;
  dateFrom: string;
  dateTo: string;
};

const EMPTY_FILTERS: OrderFilters = {
  reviewStatus: "",
  fulfillmentStatus: "",
  productId: "",
  dateFrom: "",
  dateTo: "",
};

function isoDateDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

/**
 * Each preset sets the same real filters the Shopify orders tab exposes and reuses its exact
 * fetch, rather than introducing a second customer-list data model. "Date range" and "Product"
 * simply surface the matching control for the merchant to fill in.
 */
const SEGMENTS: Array<{ label: string; value: string; filters: Partial<OrderFilters> }> = [
  { label: "All eligible customers", value: "eligible", filters: { reviewStatus: "eligible" } },
  { label: "Recent orders (last 30 days)", value: "recent", filters: {} },
  { label: "Fulfilled orders", value: "fulfilled", filters: { fulfillmentStatus: "fulfilled" } },
  { label: "Customers with no review", value: "no-review", filters: { reviewStatus: "no-review" } },
  { label: "Customers who have not received a request", value: "not-requested", filters: { reviewStatus: "not-requested" } },
  { label: "Date range", value: "date-range", filters: {} },
  { label: "Product", value: "product", filters: {} },
];

/**
 * Why a line item cannot be selected, or null when it can.
 *
 * A missing customer email is genuinely ambiguous from the data alone: the order may have none
 * on file, or Shopify may be withholding it pending this app's Protected Customer Data
 * approval. The Admin API does not distinguish the two for a nested Order.customer field.
 */
function lineItemBlocker(order: OrderRow, item: OrderLineItem): { label: string; tone: "warning" | "info" | "success" } | null {
  if (!order.customerEmail) return { label: "No customer email available", tone: "warning" };
  if (!item.localProductId) return { label: "Not in synced catalog", tone: "warning" };
  if (item.hasExistingReview) return { label: "Reviewed", tone: "success" };
  if (item.hasPendingRequest) return { label: "Request pending", tone: "info" };
  if (item.hasSentRequest) return { label: "Request sent", tone: "info" };
  return null;
}

const formatOrderDate = (value: string | null) => {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
};

/** What the create-from-csv action hands back. Mirrors CsvRequestImportResult. */
export type CsvResult = {
  totalRows: number;
  created: number;
  skippedDuplicates: number;
  missingProducts: Array<{ row: number; reason: string }>;
  errors: Array<{ row: number; reason: string }>;
};

interface Props {
  id: string;
  products: Array<{ id: string; name: string; storeId: string }>;
  customers: Array<{ name: string | null; email: string | null }>;
  delayOptions: Array<{ label: string; value: string }>;
  isMutating: boolean;
  /** False until the merchant first opens the modal. It is always mounted (Polaris overlays
   *  own their open state), and without this it fetched Shopify orders on every Requests page
   *  load, for a picker nobody had opened. */
  opened: boolean;
  csvResult?: CsvResult;
  onSubmit: (fields: Record<string, string | string[] | undefined>) => void;
}

/**
 * Choosing who to ask for a review.
 *
 * Every create path goes through a real, order-verified selection and the same
 * `create-from-orders` action. The free-text customer+product pairing this screen once offered
 * was removed in September 2026: it let a merchant request a review from any customer for any
 * product, with no server-side check that they had ever bought it. Individual Customer and
 * Customer Segment are now filters over the same real orders table, not a way around it. CSV is
 * its own already-understood trust model — merchant-supplied rows, never marked verified.
 */
export function SendRequestModal({ id, products, customers, delayOptions, isMutating, opened, csvResult, onSubmit }: Props) {
  const ordersFetcher = useFetcher<OrdersResponse>();
  const modal = useOverlay(id);


  const [source, setSource] = useState<SendSource>("shopify-orders");
  const [segment, setSegment] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<OrderFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<Record<string, Selection>>({});
  const [delayDays, setDelayDays] = useState("3");
  const [loaded, setLoaded] = useState<OrderRow[]>([]);
  const [pageInfo, setPageInfo] = useState<{ hasNextPage: boolean; endCursor: string | null }>({
    hasNextPage: false,
    endCursor: null,
  });

  const [csvName, setCsvName] = useState<string | null>(null);
  const [csvContent, setCsvContent] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvDelayDays, setCsvDelayDays] = useState("3");
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const cursorRef = useRef<string | null>(null);

  const ordersTabActive = source === "shopify-orders" || source === "individual" || (source === "segment" && Boolean(segment));

  const buildOrdersUrl = (cursor?: string | null) => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (filters.reviewStatus) params.set("reviewStatus", filters.reviewStatus);
    if (filters.fulfillmentStatus) params.set("fulfillmentStatus", filters.fulfillmentStatus);
    if (filters.productId) params.set("productId", filters.productId);
    if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
    if (filters.dateTo) params.set("dateTo", filters.dateTo);
    if (cursor) params.set("cursor", cursor);
    return `/app/requests/orders?${params.toString()}`;
  };

  // Loads real orders once the modal has been opened on that tab, debounced as the merchant
  // types. Skipped until then, and while the picker is not visible, so neither loading the
  // Requests page nor switching to CSV costs a Shopify Admin API call.
  useEffect(() => {
    if (!opened || !ordersTabActive) return;
    const timer = window.setTimeout(() => {
      cursorRef.current = null;
      ordersFetcher.load(buildOrdersUrl());
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, ordersTabActive, search, filters]);

  // Replaces the accumulated list on a fresh fetch, appends on a "Load more" one — cursorRef is
  // how those two cases are told apart.
  useEffect(() => {
    const data = ordersFetcher.data;
    if (!data) return;

    if (!data.ok) {
      if (cursorRef.current === null) setLoaded([]);
      setPageInfo({ hasNextPage: false, endCursor: null });
      return;
    }

    setLoaded((prev) => (cursorRef.current === null ? data.orders : [...prev, ...data.orders]));
    setPageInfo({ hasNextPage: data.hasNextPage, endCursor: data.endCursor });
  }, [ordersFetcher.data]);

  const applySegment = (value: string) => {
    setSegment(value);
    const preset = SEGMENTS.find((option) => option.value === value);
    if (!preset) return;
    setFilters({
      ...EMPTY_FILTERS,
      ...preset.filters,
      ...(value === "recent" ? { dateFrom: isoDateDaysAgo(30) } : {}),
    });
  };

  const rows = useMemo(
    () =>
      loaded.flatMap((order) =>
        order.lineItems.map((item) => ({
          order,
          item,
          key: `${order.shopifyOrderId}:${item.shopifyLineItemId}`,
          blocker: lineItemBlocker(order, item),
        })),
      ),
    [loaded],
  );

  const selectable = rows.filter((row) => !row.blocker);
  const allSelected = selectable.length > 0 && selectable.every((row) => Boolean(selected[row.key]));
  const selectedCount = Object.keys(selected).length;

  const selectionFor = (row: (typeof rows)[number]): Selection => ({
    productId: row.item.localProductId ?? "",
    shopifyOrderId: row.order.shopifyOrderId,
    shopifyLineItemId: row.item.shopifyLineItemId,
    orderNumber: row.order.orderNumber,
    email: row.order.customerEmail ?? "",
    name: row.order.customerName ?? row.order.customerEmail ?? "",
  });

  const toggleRow = (row: (typeof rows)[number]) =>
    setSelected((prev) => {
      if (prev[row.key]) {
        const next = { ...prev };
        delete next[row.key];
        return next;
      }
      return { ...prev, [row.key]: selectionFor(row) };
    });

  const toggleAll = () =>
    setSelected((prev) => {
      if (allSelected) {
        const next = { ...prev };
        for (const row of selectable) delete next[row.key];
        return next;
      }
      const next = { ...prev };
      for (const row of selectable) next[row.key] = selectionFor(row);
      return next;
    });

  const loadMore = () => {
    if (!pageInfo.hasNextPage || !pageInfo.endCursor || ordersFetcher.state !== "idle") return;
    cursorRef.current = pageInfo.endCursor;
    ordersFetcher.load(buildOrdersUrl(pageInfo.endCursor));
  };

  const handleCsvChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setCsvName(null);
    setCsvContent(null);
    setCsvError(null);
    if (!file) return;

    setCsvName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      if (!text.trim()) {
        setCsvError("The file is empty.");
        return;
      }
      setCsvContent(text);
    };
    reader.onerror = () => setCsvError("That file could not be read.");
    reader.readAsText(file);
  };

  const submit = () => {
    if (source === "csv") {
      if (!csvContent) return;
      onSubmit({ _intent: "create-from-csv", fileContent: csvContent, delayDays: csvDelayDays });
      return;
    }
    const selections = Object.values(selected);
    if (selections.length === 0) return;
    onSubmit({ _intent: "create-from-orders", selections: JSON.stringify(selections), delayDays: delayDays });
  };

  const ordersError = ordersFetcher.data && !ordersFetcher.data.ok ? ordersFetcher.data.error : null;
  const protectedDataLimited = Boolean(
    ordersFetcher.data &&
      ((ordersFetcher.data.ok && ordersFetcher.data.protectedCustomerDataLimited) ||
        (!ordersFetcher.data.ok && ordersFetcher.data.reason === "protected_customer_data")),
  );
  const ordersLoading = ordersFetcher.state !== "idle";

  const canSubmit = source === "csv" ? Boolean(csvContent) : selectedCount > 0;
  const submitLabel =
    source === "csv"
      ? "Send requests from file"
      : selectedCount === 0
        ? "Send requests"
        : `Send ${selectedCount} request${selectedCount === 1 ? "" : "s"}`;

  return (
    <s-modal id={id} heading="Send review requests">
      <div className={styles.sendBody}>
        <div className={styles.sourceTabs} role="tablist" aria-label="Choose who to ask">
          {SEND_SOURCES.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={source === tab.value}
              className={source === tab.value ? styles.sourceTabActive : styles.sourceTab}
              onClick={() => setSource(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {source === "csv" ? (
          <div className={styles.formFields}>
            <s-paragraph color="subdued">
              A CSV with columns for email, name and product (name or handle). Order number and delay days are
              optional per row. Anyone who already has a pending, sent or reviewed request for that product is
              skipped.
            </s-paragraph>
            {/* A native file input: Polaris's s-file-picker is not in this build, and a
                hand-drawn drop zone would be an app-owned replacement for a control the
                platform owns. */}
            <label className={styles.fileField}>
              <span className={styles.fileLabel}>CSV file</span>
              <input ref={csvInputRef} type="file" accept=".csv,text/csv" onChange={handleCsvChange} disabled={isMutating} />
            </label>
            {csvError ? <s-banner tone="critical">{csvError}</s-banner> : null}
            {csvName && !csvError ? <p className={styles.hint}>{csvName} is ready to send.</p> : null}

            <s-select
              label="Default delay"
              details="Used for rows without their own delay column."
              value={csvDelayDays}
              onChange={(event) => setCsvDelayDays((event.target as HTMLSelectElement).value)}
            >
              {delayOptions.map((option) => (
                <s-option key={option.value} value={option.value}>
                  {option.label}
                </s-option>
              ))}
            </s-select>

            {/* Every outcome the importer reports, not just the happy two.
                This said only "created, skipped" at first, so a file where forty rows named a
                product that could not be matched reported "3 created, 1 skipped" and nothing
                about the other forty. The rows themselves are listed, because "4 unmatched"
                without saying which rows is not something a merchant can act on. */}
            {csvResult ? (
              <div className={styles.csvResult}>
                <p className={styles.hint}>
                  Last upload: {csvResult.created} created, {csvResult.skippedDuplicates} skipped as already
                  requested or reviewed, out of {csvResult.totalRows} row{csvResult.totalRows === 1 ? "" : "s"}.
                </p>

                {csvResult.missingProducts.length > 0 ? (
                  <s-banner tone="warning" heading={`${csvResult.missingProducts.length} row(s) named a product that could not be matched`}>
                    <ul className={styles.issueList}>
                      {csvResult.missingProducts.slice(0, ISSUES_SHOWN).map((issue) => (
                        <li key={`missing-${issue.row}`}>
                          Row {issue.row}: {issue.reason}
                        </li>
                      ))}
                    </ul>
                    {csvResult.missingProducts.length > ISSUES_SHOWN ? (
                      <s-paragraph>
                        And {csvResult.missingProducts.length - ISSUES_SHOWN} more.
                      </s-paragraph>
                    ) : null}
                  </s-banner>
                ) : null}

                {csvResult.errors.length > 0 ? (
                  <s-banner tone="critical" heading={`${csvResult.errors.length} row(s) could not be read`}>
                    <ul className={styles.issueList}>
                      {csvResult.errors.slice(0, ISSUES_SHOWN).map((issue) => (
                        <li key={`error-${issue.row}`}>
                          Row {issue.row}: {issue.reason}
                        </li>
                      ))}
                    </ul>
                    {csvResult.errors.length > ISSUES_SHOWN ? (
                      <s-paragraph>And {csvResult.errors.length - ISSUES_SHOWN} more.</s-paragraph>
                    ) : null}
                  </s-banner>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div className={styles.formFields}>
            {source === "individual" ? (
              <>
                <s-paragraph color="subdued">
                  Search by name, email or order number. Only real purchases from this store are eligible.
                </s-paragraph>
                {customers.length > 0 ? (
                  <s-select
                    label="Jump to a recent customer"
                    value=""
                    onChange={(event) => setSearch((event.target as HTMLSelectElement).value)}
                  >
                    <s-option value="">Choose a customer</s-option>
                    {customers
                      .filter((customer) => customer.email)
                      .map((customer) => (
                        <s-option key={customer.email ?? ""} value={customer.email ?? ""}>
                          {customer.name ? `${customer.name} (${customer.email})` : customer.email}
                        </s-option>
                      ))}
                  </s-select>
                ) : null}
              </>
            ) : null}

            {source === "segment" ? (
              <s-select
                label="Segment"
                value={segment}
                onChange={(event) => applySegment((event.target as HTMLSelectElement).value)}
              >
                <s-option value="">Choose a segment</s-option>
                {SEGMENTS.map((option) => (
                  <s-option key={option.value} value={option.value}>
                    {option.label}
                  </s-option>
                ))}
              </s-select>
            ) : null}

            {ordersTabActive ? (
              <>
                <s-search-field
                  label="Search orders"
                  placeholder="Customer, email, or order number"
                  value={search}
                  onInput={(event) => setSearch((event.target as HTMLInputElement).value)}
                />

                <div className={styles.orderFilters}>
                  <s-select
                    label="Review status"
                    value={filters.reviewStatus}
                    onChange={(event) =>
                      setFilters((prev) => ({ ...prev, reviewStatus: (event.target as HTMLSelectElement).value }))
                    }
                  >
                    {REVIEW_STATUS_OPTIONS.map((option) => (
                      <s-option key={option.value || "all"} value={option.value}>
                        {option.label}
                      </s-option>
                    ))}
                  </s-select>

                  <s-select
                    label="Fulfillment"
                    value={filters.fulfillmentStatus}
                    onChange={(event) =>
                      setFilters((prev) => ({ ...prev, fulfillmentStatus: (event.target as HTMLSelectElement).value }))
                    }
                  >
                    {FULFILLMENT_OPTIONS.map((option) => (
                      <s-option key={option.value || "all"} value={option.value}>
                        {option.label}
                      </s-option>
                    ))}
                  </s-select>

                  <s-select
                    label="Product"
                    value={filters.productId}
                    onChange={(event) =>
                      setFilters((prev) => ({ ...prev, productId: (event.target as HTMLSelectElement).value }))
                    }
                  >
                    <s-option value="">All products</s-option>
                    {products.map((product) => (
                      <s-option key={product.id} value={product.id}>
                        {product.name}
                      </s-option>
                    ))}
                  </s-select>

                  {/* s-date-field, not a text field with type="date": the Polaris element
                      brings the admin's own calendar and its keyboard model. */}
                  <s-date-field
                    label="From"
                    value={filters.dateFrom}
                    onChange={(event) => setFilters((prev) => ({ ...prev, dateFrom: (event.target as HTMLInputElement).value }))}
                  />
                  <s-date-field
                    label="To"
                    value={filters.dateTo}
                    onChange={(event) => setFilters((prev) => ({ ...prev, dateTo: (event.target as HTMLInputElement).value }))}
                  />
                </div>

                {/* Confirmed against this app's real connected store: Shopify withholds customer
                    name and email until Protected Customer Data approval completes. Said plainly
                    rather than shown as "no matching orders", which would look like a bug. */}
                {protectedDataLimited ? (
                  <s-banner tone="warning" heading="Customer names and emails are not available yet">
                    <s-paragraph>
                      This app has not completed Shopify&apos;s Protected Customer Data approval. Searching by order
                      number still works, as does browsing by product and date. Nothing needs doing here.
                    </s-paragraph>
                  </s-banner>
                ) : ordersError ? (
                  <s-banner tone="critical" heading="Unable to load Shopify orders">
                    <s-paragraph>{ordersError}</s-paragraph>
                  </s-banner>
                ) : null}

                {/* A list, not a table.
                    Six columns do not fit the modal Polaris draws — at its real width the last
                    column was clipped, and the review status in it is the thing that decides
                    whether a line item can be chosen at all. `size="max"` does not widen it:
                    React 19 writes `size` as an HTML attribute and this build reads only the
                    property, so the element carries size="max" while its dialog stays
                    size-base. Widening it with app CSS would be overriding a Polaris control,
                    which DESIGN.md forbids. So the content fits the dialog instead, and reads
                    better small: one row per line item, the product under the customer, the
                    status on the right. */}
                {selectable.length > 0 ? (
                  <div className={styles.selectAllRow}>
                    <label className={styles.selectAllLabel}>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        disabled={isMutating}
                        onChange={toggleAll}
                      />
                      <span>Select every eligible order on screen</span>
                    </label>
                  </div>
                ) : null}

                <ul className={styles.orderList}>
                  {ordersLoading && rows.length === 0 ? (
                    <li className={styles.orderListEmpty}>Loading Shopify orders…</li>
                  ) : rows.length === 0 ? (
                    <li className={styles.orderListEmpty}>No matching orders.</li>
                  ) : (
                    rows.map((row) => (
                      <li key={row.key} className={row.blocker ? styles.orderRowBlocked : styles.orderRow}>
                        <label className={styles.orderRowLabel}>
                          {/* Named explicitly rather than leaving it to the text beside it:
                              the row's wording changes with the data, and a checkbox in a list
                              of four similar ones needs to say which line item it is. */}
                          <input
                            type="checkbox"
                            checked={Boolean(selected[row.key])}
                            disabled={isMutating || Boolean(row.blocker)}
                            onChange={() => toggleRow(row)}
                            aria-label={`Send a request for ${row.item.localProductName ?? row.item.title} from order ${row.order.orderNumber}`}
                          />
                          <span className={styles.orderRowText}>
                            <span className={styles.orderRowTop}>
                              <span className={styles.orderRowCustomer}>
                                {row.order.customerName ?? row.order.customerEmail ?? "No customer on file"}
                              </span>
                              <span className={styles.orderRowOrder}>
                                {row.order.orderNumber} · {formatOrderDate(row.order.processedAt)}
                              </span>
                            </span>
                            <span className={styles.orderRowProduct}>{row.item.localProductName ?? row.item.title}</span>
                          </span>
                        </label>
                        <span className={styles.orderRowStatus}>
                          {row.blocker ? (
                            <s-badge tone={row.blocker.tone}>{row.blocker.label}</s-badge>
                          ) : (
                            <s-badge tone="success">Eligible</s-badge>
                          )}
                        </span>
                      </li>
                    ))
                  )}
                </ul>


                <div className={styles.ordersFooter}>
                  <p className={styles.hint} role="status" aria-live="polite">
                    {selectedCount > 0
                      ? `${selectedCount} selected`
                      : rows.length > 0
                        ? `${rows.length} loaded`
                        : ""}
                  </p>
                  {pageInfo.hasNextPage ? (
                    <s-button variant="tertiary" {...(ordersLoading ? { disabled: true } : {})} onClick={loadMore}>
                      {ordersLoading ? "Loading…" : "Load more orders"}
                    </s-button>
                  ) : null}
                </div>

                <s-select
                  label="Send after"
                  value={delayDays}
                  onChange={(event) => setDelayDays((event.target as HTMLSelectElement).value)}
                >
                  {delayOptions.map((option) => (
                    <s-option key={option.value} value={option.value}>
                      {option.label}
                    </s-option>
                  ))}
                </s-select>
              </>
            ) : (
              <p className={styles.hint}>Choose a segment to see the customers it matches.</p>
            )}
          </div>
        )}
      </div>

      {/* An app-owned row holding Polaris buttons: s-modal renders only a default slot in this
          build, so a child slotted as an action lands in the body looking almost right. */}
      <div className={styles.modalActions}>
        <s-button variant="secondary" onClick={() => modal.hide()}>
          Cancel
        </s-button>
        <s-button variant="primary" {...(isMutating || !canSubmit ? { disabled: true } : {})} onClick={submit}>
          {isMutating ? "Sending…" : submitLabel}
        </s-button>
      </div>
    </s-modal>
  );
}
