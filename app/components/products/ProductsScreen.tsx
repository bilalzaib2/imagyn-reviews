// The product catalogue, rebuilt on Polaris web components.
//
// WHAT THIS SCREEN IS FOR
//
// The one that shipped answers "what did the sync pull in?" — name, handle, type, status,
// date. All five of those a merchant can already read in Shopify's own Products admin, so the
// screen duplicated a better list and said nothing about reviews.
//
// Every product row already carries its review statistics: `totalReviews` and `averageRating`
// are denormalized columns on Product, recalculated by review.server.ts after every review
// mutation. Nothing new is computed here and nothing is estimated — the columns are read
// straight off the rows the loader already returned, and the catalogue-wide coverage figures
// come from getProductReviewCoverage, the same two indexed COUNTs the Dashboard already runs.
//
// TWO CORRECTIONS THE REBUILD MAKES
//
//  1. "Last synced" reads `lastSyncedAt`, not `updatedAt`. The schema says why they are
//     separate fields: review-stat recalculation also touches the row, so `updatedAt` makes a
//     product look freshly synced when all that happened was someone left it a review. The
//     old column was therefore wrong whenever it mattered.
//  2. A product with no reviews says so, rather than rendering "0" beside a 0-star average
//     that reads like a catalogue of one-star products.
//
// WHAT DID NOT CHANGE
//
// The action: one `_intent: "sync-products"` post, the `/app/products/sync-status` poll, the
// cursor-stack pagination, the 280ms search debounce and every reason the legacy screen's
// comments give for the exact dependency arrays those effects use. Those comments record live
// incidents; the effects are carried over deliberately unchanged.
import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher, useLoaderData, useLocation, useNavigation, useRevalidator, useSearchParams } from "react-router";

import { Table, type TableColumn } from "../ui/Table";
import { showToast } from "../ui/toast";
import type { ProductSyncState } from "../../services/store.server";
import {
  historyForNextPage,
  historyForPreviousPage,
  pageNumberFor,
  parseCursorHistory,
  rangeFor,
  serializeCursorHistory,
  totalPagesFor,
} from "../../services/cursorPagination.shared";
import styles from "../../styles/app.products.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

/** Matches app.products.tsx's PRODUCTS_PAGE_SIZE. Imported rather than restated would be
 *  better, but the route imports this module, so the constant would be a cycle. The page-count
 *  arithmetic is asserted against the fixture in the browser suite. */
const PRODUCTS_PAGE_SIZE = 25;

const POLL_INTERVAL_MS = 1500;

interface ProductRow {
  id: string;
  name: string;
  handle: string | null;
  vendor: string | null;
  productType: string | null;
  status: string | null;
  featuredImage: string | null;
  averageRating: number;
  totalReviews: number;
  lastSyncedAt: Date | string | null;
}

/** Exactly what app/routes/app.products.tsx's loader returns. */
export interface ProductsScreenData {
  products: ProductRow[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
  search: string;
  syncState: ProductSyncState | null;
  coverage: { totalProducts: number; withoutReviews: number } | null;
  error: string | null;
}

type ProductsActionData = { ok: boolean; started?: boolean; error?: string };

const formatCount = (value: number) => new Intl.NumberFormat("en").format(value);

const formatDate = (value: Date | string) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));

function statusToneFor(status: string | null) {
  const normalized = status?.toLowerCase() ?? "";
  if (normalized === "active") return "success" as const;
  if (normalized === "archived") return "warning" as const;
  return "neutral" as const;
}

function statusLabelFor(status: string | null) {
  if (!status) return "Unknown";
  const normalized = status.toLowerCase();
  return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}`;
}

export function ProductsScreen() {
  const { products, nextCursor, hasMore, totalCount, search, syncState: initialSyncState, coverage, error } =
    useLoaderData() as ProductsScreenData;

  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const syncFetcher = useFetcher<ProductsActionData>();
  const statusFetcher = useFetcher<ProductSyncState>();

  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState(search);
  const [syncState, setSyncState] = useState<ProductSyncState | null>(initialSyncState);

  const isLoading = navigation.state !== "idle";
  const isSyncing = syncState?.status === "running";
  const syncBusy = isSyncing || syncFetcher.state !== "idle";

  const cursorHistory = useMemo(() => parseCursorHistory(searchParams.get("history")), [searchParams]);
  const currentPage = pageNumberFor(cursorHistory);
  const totalPages = totalPagesFor(totalCount, PRODUCTS_PAGE_SIZE);
  const { start: rangeStart, end: rangeEnd } = rangeFor(currentPage, PRODUCTS_PAGE_SIZE, totalCount, products.length);

  const attempted = (syncState?.synced ?? 0) + (syncState?.failed ?? 0);
  const percent =
    syncState?.total && syncState.total > 0 ? Math.min(100, Math.round((attempted / syncState.total) * 100)) : null;

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  // Carried over from the legacy screen, including the omissions. `searchParams` is not a
  // dependency because Next/Previous also changes it, and this effect's debounce would then
  // fire 280ms later and strip the cursor it just set — snapping the merchant back to page 1.
  // `setSearchParams` is omitted for the same reason: React Router does not guarantee its
  // identity, and a fresh reference re-triggered exactly that revert. Both were confirmed live
  // on the legacy screen; see its comments for the full account.
  const searchParamsRef = useRef(searchParams);
  useEffect(() => {
    searchParamsRef.current = searchParams;
  }, [searchParams]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const next = new URLSearchParams(searchParamsRef.current);
      const trimmed = searchInput.trim();
      if (trimmed) next.set("search", trimmed);
      else next.delete("search");
      next.delete("cursor");
      next.delete("history");
      setSearchParams(next);
    }, 280);

    return () => window.clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  useEffect(() => {
    if (statusFetcher.data) setSyncState(statusFetcher.data);
  }, [statusFetcher.data]);

  // Polls the dedicated status route rather than re-running this page's loader, so a tick does
  // not re-query and re-serialize 25 products every 1.5 seconds.
  useEffect(() => {
    if (!isSyncing) return;

    let timeout: ReturnType<typeof setTimeout>;
    const poll = () => {
      if (statusFetcher.state === "idle") statusFetcher.load("/app/products/sync-status");
      timeout = setTimeout(poll, POLL_INTERVAL_MS);
    };
    timeout = setTimeout(poll, POLL_INTERVAL_MS);

    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSyncing]);

  // Fires once, on the running -> finished transition. The revalidate matters: a full catalogue
  // sync can change far more rows than the page currently on screen.
  const previousStatus = useRef<ProductSyncState["status"] | null>(initialSyncState?.status ?? null);
  useEffect(() => {
    const was = previousStatus.current;
    const now = syncState?.status ?? null;

    if (was === "running" && now === "completed") {
      showToast(`Synced ${formatCount(syncState?.synced ?? 0)} products.`);
      revalidator.revalidate();
    } else if (was === "running" && now === "failed") {
      showToast(syncState?.error || "Product sync failed.", { isError: true });
      revalidator.revalidate();
    }

    previousStatus.current = now;
  }, [syncState, revalidator]);

  useEffect(() => {
    if (!syncFetcher.data) return;

    if (!syncFetcher.data.ok) {
      showToast(syncFetcher.data.error || "Unable to start product sync.", { isError: true });
      return;
    }

    // Optimistic, so the progress bar appears on click rather than up to 1.5s later. The next
    // poll replaces it with the server's own numbers either way.
    setSyncState({
      status: "running",
      total: null,
      synced: 0,
      failed: 0,
      startedAt: new Date(),
      finishedAt: null,
      error: null,
    });
  }, [syncFetcher.data]);

  const startSync = () => {
    syncFetcher.submit({ _intent: "sync-products" }, { method: "post" });
  };

  const goToPreviousPage = () => {
    if (cursorHistory.length === 0) return;
    const next = new URLSearchParams(searchParams);
    const history = historyForPreviousPage(cursorHistory);
    if (history.length > 0) {
      next.set("cursor", history[history.length - 1]);
      next.set("history", serializeCursorHistory(history));
    } else {
      next.delete("cursor");
      next.delete("history");
    }
    setSearchParams(next);
  };

  const goToNextPage = () => {
    if (!nextCursor) return;
    const next = new URLSearchParams(searchParams);
    next.set("cursor", nextCursor);
    next.set("history", serializeCursorHistory(historyForNextPage(cursorHistory, nextCursor)));
    setSearchParams(next);
  };

  const columns: TableColumn<ProductRow>[] = [
    {
      key: "product",
      header: "Product",
      width: "40%",
      widthNarrow: "58%",
      render: (product) => (
        // A genuine <a href> with no competing onClick. App Bridge owns navigation in an
        // embedded app: it intercepts the native click and dispatches "shopify:navigate",
        // which AppProvider turns into the real navigate(). A react-router <Link>
        // preventDefaults that click and performs its own transition, which in this context
        // never updates the URL — the legacy screen hit exactly that.
        <a className={styles.productCell} href={`/app/products/${product.id}${appContextSearch(location.search)}`}>
          {product.featuredImage ? (
            <img className={styles.productImage} src={product.featuredImage} alt="" loading="lazy" />
          ) : (
            <span className={styles.productImagePlaceholder} aria-hidden="true" />
          )}
          <span className={styles.productMeta}>
            <span className={styles.productName}>{product.name}</span>
            <span className={styles.productSub}>
              {[product.vendor, product.productType].filter(Boolean).join(" · ") || product.handle || "—"}
            </span>
          </span>
        </a>
      ),
    },
    {
      key: "reviews",
      header: "Reviews",
      width: "16%",
      widthNarrow: "22%",
      align: "end",
      numeric: true,
      render: (product) =>
        product.totalReviews === 0 ? (
          <span className={styles.noReviews}>None yet</span>
        ) : (
          formatCount(product.totalReviews)
        ),
    },
    {
      key: "rating",
      header: "Rating",
      width: "14%",
      align: "end",
      numeric: true,
      hideOnNarrow: true,
      // A product with no reviews has no rating. Rendering averageRating's default of 0 here
      // puts "0.0" in a star column, which reads as a one-star catalogue.
      render: (product) =>
        product.totalReviews === 0 ? (
          <span className={styles.noReviews}>—</span>
        ) : (
          <span className={styles.rating} aria-label={`${product.averageRating.toFixed(1)} out of 5 stars`}>
            {product.averageRating.toFixed(1)}{" "}
            {/* The gold reads 4.2:1 on white, which clears the 3:1 bar for a decorative glyph
                but not the 4.5:1 one for text. So the number carries the colour of text and
                only the star is gold — the same split DESIGN.md's contrast table describes. */}
            <span className={styles.ratingStar} aria-hidden="true">
              ★
            </span>
          </span>
        ),
    },
    {
      key: "status",
      header: "Status",
      width: "14%",
      widthNarrow: "20%",
      hideOnCramped: true,
      render: (product) => <s-badge tone={statusToneFor(product.status)}>{statusLabelFor(product.status)}</s-badge>,
    },
    {
      key: "lastSyncedAt",
      header: "Last synced",
      width: "16%",
      align: "end",
      hideOnNarrow: true,
      // lastSyncedAt, not updatedAt — see this file's header comment.
      render: (product) => (product.lastSyncedAt ? formatDate(product.lastSyncedAt) : "Never"),
    },
  ];

  return (
    <s-page heading="Products" inlineSize="large">
      <div className={styles.pageActions}>
        <s-button variant="primary" onClick={startSync} {...(syncBusy ? { disabled: true } : {})}>
          {isSyncing ? "Syncing…" : "Sync products"}
        </s-button>
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Your Shopify catalogue, with the reviews each product has collected. Syncing brings in
          new products and updates the ones you already have.
        </s-paragraph>
      </div>

      {error ? (
        <s-section>
          <s-banner tone="critical" heading="Unable to load products">
            <s-paragraph>{error}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      {isSyncing ? (
        <s-section>
          {/* An app-owned progress surface: Polaris web components have no determinate
              progress bar in the build this app loads. */}
          <div className={styles.syncPanel} role="status" aria-live="polite">
            <p className={styles.syncLabel}>
              {syncState?.total
                ? `Syncing products — ${formatCount(attempted)} of ${formatCount(syncState.total)}${
                    percent !== null ? ` (${percent}%)` : ""
                  }`
                : `Syncing products — ${formatCount(syncState?.synced ?? 0)} so far`}
            </p>
            <div
              className={styles.syncTrack}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              {...(percent !== null ? { "aria-valuenow": percent } : {})}
            >
              <div
                className={`${styles.syncFill} ${percent === null ? styles.syncFillIndeterminate : ""}`}
                style={percent !== null ? { width: `${percent}%` } : undefined}
              />
            </div>
          </div>
        </s-section>
      ) : syncState?.status === "failed" ? (
        <s-section>
          <s-banner tone="critical" heading="The last sync failed">
            <s-paragraph>{syncState.error || "No reason was recorded."}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      {/* Catalogue-wide, from getProductReviewCoverage — not counted from the page on screen,
          which would report 25 products on a 400-product store. Omitted entirely when the
          loader could not read it, rather than shown as zeroes. */}
      {coverage && coverage.totalProducts > 0 ? (
        <s-section>
          <div className={styles.coverage}>
            <div className={styles.coverageFigures}>
              <div className={styles.coverageItem} role="group" aria-label="Products synced">
                <span className={styles.coverageValue}>{formatCount(coverage.totalProducts)}</span>
                <span className={styles.coverageLabel}>Products synced</span>
              </div>
              <div className={styles.coverageItem} role="group" aria-label="Products with reviews">
                <span className={styles.coverageValue}>
                  {formatCount(coverage.totalProducts - coverage.withoutReviews)}
                </span>
                <span className={styles.coverageLabel}>With reviews</span>
              </div>
              <div className={styles.coverageItem} role="group" aria-label="Products waiting for a first review">
                <span className={styles.coverageValue}>{formatCount(coverage.withoutReviews)}</span>
                <span className={styles.coverageLabel}>Waiting for a first review</span>
              </div>
            </div>
            {coverage.withoutReviews > 0 ? (
              <s-button variant="secondary" href={`/app/requests${appContextSearch(location.search)}`}>
                Send review requests
              </s-button>
            ) : null}
          </div>
        </s-section>
      ) : null}

      <s-section>
        <div className={styles.searchField}>
          <s-search-field
            label="Search products"
            placeholder="Search by name, handle or vendor"
            value={searchInput}
            onInput={(event) => setSearchInput((event.target as HTMLInputElement).value)}
          />
        </div>

        <p className={styles.resultCount} role="status" aria-live="polite">
          {totalCount === 0
            ? search
              ? `Nothing matches “${search}”.`
              : "No products synced yet."
            : `Showing ${formatCount(rangeStart)}–${formatCount(rangeEnd)} of ${formatCount(totalCount)} product${
                totalCount === 1 ? "" : "s"
              }.`}
        </p>

        <Table
          rows={products}
          columns={columns}
          getRowKey={(product) => product.id}
          ariaLabel="Synced products"
          empty={
            <div className={styles.emptyState}>
              <h2 className={styles.emptyTitle}>
                {search ? "No products match that" : "No products synced yet"}
              </h2>
              <p className={styles.emptyBody}>
                {search
                  ? "Try a shorter word, or clear the search to see the whole catalogue."
                  : "Sync your Shopify catalogue to connect products with reviews and widgets."}
              </p>
              {search ? (
                <s-button variant="secondary" onClick={() => setSearchInput("")}>
                  Clear search
                </s-button>
              ) : (
                <s-button variant="primary" onClick={startSync} {...(syncBusy ? { disabled: true } : {})}>
                  {isSyncing ? "Syncing…" : "Sync products"}
                </s-button>
              )}
            </div>
          }
        />

        {totalPages > 1 ? (
          <div className={styles.pagination}>
            <s-button
              variant="secondary"
              onClick={goToPreviousPage}
              {...(cursorHistory.length === 0 || isLoading ? { disabled: true } : {})}
            >
              Previous
            </s-button>
            <p className={styles.pageInfo}>
              Page {formatCount(currentPage)} of {formatCount(totalPages)}
            </p>
            <s-button
              variant="secondary"
              onClick={goToNextPage}
              {...(!hasMore || !nextCursor || isLoading ? { disabled: true } : {})}
            >
              Next
            </s-button>
          </div>
        ) : null}
      </s-section>
    </s-page>
  );
}
