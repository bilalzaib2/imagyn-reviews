// The reviews workspace, rebuilt on Polaris web components.
//
// The merchant's main job in this app: read what customers said, decide what goes on the
// storefront, and answer. Everything on this screen serves one of those three.
//
// WHAT CHANGED FROM THE SCREEN IT REPLACES
//
//   full width            s-page inlineSize="large", so the queue uses the admin rather than
//                         sitting in a 1120px column with the review text clipped at two lines
//   native controls       every button, field, badge, banner, menu and modal is Shopify's
//   one place to import   the CSV import modal is gone; Settings → Import reviews is the one
//                         importer, and it already does more (dry run, undo, batch history)
//   lightbox              media opens over the page instead of in a new tab, so checking a
//                         photo does not cost the merchant their place in the queue
//
// WHAT DID NOT CHANGE
//
// The loader, the action, every form field name and every `_intent` value except `import-csv`,
// which this screen no longer submits. app.reviews.actionContract.test.ts pins what the server
// accepts; redesignDispatch.test.ts pins that these two renderings agree about what they send.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useFetcher, useLoaderData, useLocation, useNavigate, useNavigation, useRevalidator, useSearchParams } from "react-router";

import { ReviewDetailPanel } from "./ReviewDetailPanel";
import { StarRating } from "./StarRating";
import {
  REVIEWS_PAGE_SIZE,
  REVIEW_STATUS_LABEL,
  REVIEW_STATUS_TONE,
  STATUS_FILTER_OPTIONS,
  formatCount,
  formatShortDate,
} from "./reviewsScreen.shared";
import { Table, type TableColumn } from "../ui/Table";
import { WorkspaceTabs } from "../ui/WorkspaceTabs";
import { REVIEW_WORKSPACE_TABS } from "../ui/reviewWorkspaceTabs";
import { AppLink } from "../ui/AppLink";
import { showToast } from "../ui/toast";
import { useOverlay } from "../ui/useOverlay";
import type { ProductAiSummaryRecord } from "../../services/aiSummary.server";
import type { ReviewWithProduct } from "../../services/review.server";
import type { AiReplyTone } from "../../services/ai/replyTone.shared";
import { REVIEW_HIDE_REASONS, ReviewStatus, type ReviewHideReasonId } from "../../services/review.shared";
import {
  historyForNextPage,
  historyForPreviousPage,
  pageNumberFor,
  parseCursorHistory,
  rangeFor,
  totalPagesFor,
} from "../../services/cursorPagination.shared";
import styles from "../../styles/app.reviews.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

const HIDE_MODAL = "reviews-hide-modal";
const DELETE_MODAL = "reviews-delete-modal";
const FILTERS_MENU = "reviews-filters-menu";

type ReviewsActionData = { ok: boolean; intent?: string; error?: string; message?: string; draft?: string };

type ReviewsLoaderData = {
  reviews: ReviewWithProduct[];
  statusCounts: { all: number; archived: number; PENDING: number; APPROVED: number; REJECTED: number };
  focusReviewId: string;
  focusReplyEditor: boolean;
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
  aiSummaries: Record<string, ProductAiSummaryRecord>;
  error: string | null;
  search: string;
  status: string;
  rating: string;
  product: string;
  dateFrom: string;
  dateTo: string;
  verifiedPurchase: boolean;
  archived: boolean;
  sort: string;
};

/** Compact row signals. Each renders only when its condition is genuinely true, so a row with
 *  nothing notable stays quiet and a row that lights up means something. */
function MediaIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="4.5" width="12" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M5.5 4.5l1.2-1.8h2.6l1.2 1.8" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="8" cy="9" r="2.2" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function ReplyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 9.5c0-2.8 2.2-5 5-5s5 2.2 5 5-2.2 5-5 5H5.2L3 16v-3.2C3 11.8 3 10.6 3 9.5z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FeaturedIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1.6l1.85 3.75 4.15.6-3 2.93.7 4.13L8 11.05l-3.7 1.96.7-4.13-3-2.93 4.15-.6z" />
    </svg>
  );
}

export function ReviewsScreen() {
  const loaderData = useLoaderData() as ReviewsLoaderData;
  const {
    search: initialSearch,
    status: initialStatus,
    rating: initialRating,
    product: initialProduct,
    dateFrom: initialDateFrom,
    dateTo: initialDateTo,
    verifiedPurchase: initialVerifiedPurchase,
    sort: initialSort,
    focusReviewId,
    focusReplyEditor,
  } = loaderData;

  const mutationFetcher = useFetcher<ReviewsActionData>();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const hideModal = useOverlay(HIDE_MODAL);
  const deleteModal = useOverlay(DELETE_MODAL);

  // Pagination goes through a fetcher, not the URL. Reproduced live on the screen this
  // replaces: clicking Next changed the URL, the loader returned page 2, and Shopify Admin's
  // shell — which owns the outer iframe URL — reconciled it back to its own last-known URL a
  // moment later, landing on page 1 every time. A fetcher re-runs the loader over a plain
  // request without touching window.history, so there is nothing for the shell to revert.
  const pageFetcher = useFetcher<ReviewsLoaderData>();

  /** Identifies the current filter combination, so a page fetched under a since-changed one is
   *  never shown after the merchant changes a filter. */
  const filterKey = JSON.stringify([
    initialSearch,
    initialStatus,
    initialRating,
    initialProduct,
    initialDateFrom,
    initialDateTo,
    initialVerifiedPurchase,
    initialSort,
    loaderData.archived,
  ]);

  // A stack of every cursor visited to reach the current page — the page number a bare cursor
  // cannot express. Seeded from the URL so a bookmark into a page still lands there.
  const [cursorHistory, setCursorHistory] = useState<string[]>(() => parseCursorHistory(searchParams.get("history")));

  // Reset to page 1 when the filters change, during render rather than in an effect that would
  // run one render late and flash the old page's rows under the new filters.
  const [lastFilterKey, setLastFilterKey] = useState(filterKey);
  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey);
    setCursorHistory([]);
  }

  const pageFetcherEpochRef = useRef<string | null>(null);
  const activeData = pageFetcher.data && pageFetcherEpochRef.current === filterKey ? pageFetcher.data : loaderData;
  const { reviews, nextCursor, hasMore, totalCount, aiSummaries, statusCounts, error } = activeData;
  const isArchiveView = activeData.archived;

  const isLoading = navigation.state !== "idle" || pageFetcher.state !== "idle";
  const isMutating = mutationFetcher.state !== "idle";

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(focusReviewId || null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [replyDraft, setReplyDraft] = useState("");
  const [hidePrompt, setHidePrompt] = useState<{ kind: "single"; reviewId: string } | { kind: "bulk" } | null>(null);
  const [hideReason, setHideReason] = useState<ReviewHideReasonId>(REVIEW_HIDE_REASONS[0].id);
  const [deletePrompt, setDeletePrompt] = useState<{ kind: "single"; reviewId: string } | { kind: "bulk" } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  /** Shown when App Bridge is absent and a toast therefore never appeared. Never both. */
  const [inlineResult, setInlineResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [optimisticStatus, setOptimisticStatus] = useState<Record<string, ReviewStatus>>({});
  const [optimisticDeleted, setOptimisticDeleted] = useState<Record<string, true>>({});
  const [optimisticReply, setOptimisticReply] = useState<Partial<Record<string, string | null>>>({});
  const [optimisticRepliedAt, setOptimisticRepliedAt] = useState<Partial<Record<string, Date | null>>>({});
  const [optimisticDeletedMediaIds, setOptimisticDeletedMediaIds] = useState<Record<string, true>>({});

  const clearOptimistic = () => {
    setOptimisticStatus({});
    setOptimisticDeleted({});
    setOptimisticReply({});
    setOptimisticRepliedAt({});
    setOptimisticDeletedMediaIds({});
  };

  useEffect(() => {
    setSearchInput(initialSearch);
  }, [initialSearch]);

  const lastResultRef = useRef<ReviewsActionData | null>(null);

  useEffect(() => {
    const result = mutationFetcher.data;
    if (mutationFetcher.state !== "idle" || !result || result === lastResultRef.current) return;
    lastResultRef.current = result;

    if (!result.ok) {
      const text = result.error || "That action did not go through.";
      if (!showToast(text, { isError: true })) setInlineResult({ ok: false, text });
      // A failed draft never touched a review, so the reply the merchant was writing stays
      // exactly as they left it.
      if (result.intent !== "draftReply") clearOptimistic();
      return;
    }

    // A draft changes nothing in the database — it fills the reply box with a suggestion the
    // merchant still has to publish themselves. No toast, no revalidate.
    if (result.intent === "draftReply") {
      setReplyDraft(result.draft || "");
      return;
    }

    setInlineResult(null);
    const text = result.message || "Review updated.";
    if (!showToast(text)) setInlineResult({ ok: true, text });
    setSelectedIds([]);
    clearOptimistic();
    revalidator.revalidate();
  }, [mutationFetcher.state, mutationFetcher.data, revalidator]);

  // Debounced search. searchParams is deliberately read through a ref rather than being a
  // dependency: paging also changes searchParams, and re-running this would strip the cursor
  // it just set and snap the merchant back to page 1.
  const searchParamsRef = useRef(searchParams);
  useEffect(() => {
    searchParamsRef.current = searchParams;
  }, [searchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParamsRef.current);
      const trimmed = searchInput.trim();
      if (trimmed) next.set("search", trimmed);
      else next.delete("search");
      next.delete("cursor");
      next.delete("history");
      setSearchParams(next);
    }, 280);

    return () => window.clearTimeout(timer);
  }, [searchInput, setSearchParams]);

  const updateQuery = (updates: Record<string, string | boolean | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === "" || value === false) next.delete(key);
      else next.set(key, String(value));
    }
    next.delete("cursor");
    next.delete("history");
    setSearchParams(next);
  };

  const effectiveReviews = useMemo(
    () =>
      reviews
        .filter((review) => !optimisticDeleted[review.id])
        .map((review) => ({
          ...review,
          status: optimisticStatus[review.id] || review.status,
          reply: optimisticReply[review.id] !== undefined ? (optimisticReply[review.id] ?? null) : review.reply,
          repliedAt:
            optimisticRepliedAt[review.id] !== undefined ? (optimisticRepliedAt[review.id] ?? null) : review.repliedAt,
        })),
    [reviews, optimisticDeleted, optimisticStatus, optimisticReply, optimisticRepliedAt],
  );

  // A selection that no longer exists is dropped; one that was never made is not invented. The
  // screen opens on the queue, not on a review the merchant did not choose — except for the
  // deep link from the notification email, which is an explicit choice made elsewhere.
  useEffect(() => {
    if (isLoading || isMutating || !selectedReviewId) return;
    if (!effectiveReviews.some((review) => review.id === selectedReviewId)) setSelectedReviewId(null);
  }, [effectiveReviews, selectedReviewId, isLoading, isMutating]);

  const selectedReview = useMemo(
    () => effectiveReviews.find((review) => review.id === selectedReviewId) ?? null,
    [effectiveReviews, selectedReviewId],
  );

  useEffect(() => {
    setReplyDraft(selectedReview?.reply ?? "");
  }, [selectedReview?.id, selectedReview?.reply]);

  // Escape closes the drawer. Bound to the document because focus is usually still on the row
  // the merchant arrowed to, not inside the drawer.
  useEffect(() => {
    if (!selectedReviewId) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setSelectedReviewId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedReviewId]);

  const activeIntent = mutationFetcher.formData?.get("_intent")?.toString() ?? "";
  const isReplySaving = isMutating && activeIntent.startsWith("reply");
  const isDraftingReply = isMutating && activeIntent === "draftReply";

  const submitMutation = (payload: Record<string, string | string[]>) => {
    setInlineResult(null);
    const formData = new FormData();
    for (const [key, value] of Object.entries(payload)) {
      if (Array.isArray(value)) value.forEach((item) => formData.append(key, item));
      else formData.append(key, value);
    }
    mutationFetcher.submit(formData, { method: "post" });
  };

  const currentPage = pageNumberFor(cursorHistory);
  const totalPages = totalPagesFor(totalCount, REVIEWS_PAGE_SIZE);
  const { start: rangeStart, end: rangeEnd } = rangeFor(currentPage, REVIEWS_PAGE_SIZE, totalCount, reviews.length);

  const buildPageFetchUrl = (cursor?: string) => {
    const params = new URLSearchParams(searchParams);
    params.delete("cursor");
    params.delete("history");
    if (cursor) params.set("cursor", cursor);
    const query = params.toString();
    return query ? `/app/reviews?${query}` : "/app/reviews";
  };

  const goToPreviousPage = () => {
    if (cursorHistory.length === 0) return;
    const next = historyForPreviousPage(cursorHistory);
    setCursorHistory(next);
    pageFetcherEpochRef.current = filterKey;
    pageFetcher.load(buildPageFetchUrl(next.length > 0 ? next[next.length - 1] : undefined));
  };

  const goToNextPage = () => {
    if (!nextCursor) return;
    setCursorHistory(historyForNextPage(cursorHistory, nextCursor));
    pageFetcherEpochRef.current = filterKey;
    pageFetcher.load(buildPageFetchUrl(nextCursor));
  };

  const statusCountFor = (status: string) =>
    status === "" ? statusCounts.all : (statusCounts[status as keyof typeof statusCounts] ?? 0);

  const activeFilterCount = [
    initialRating,
    initialProduct,
    initialDateFrom,
    initialDateTo,
    initialVerifiedPurchase ? "yes" : "",
    initialSort === "helpful" ? "yes" : "",
  ].filter(Boolean).length;

  const applySingleStatus = (reviewId: string, status: ReviewStatus) => {
    // Hiding always asks why. Approving does not: restoring a review to the storefront needs no
    // justification, and a prompt there would only train merchants to dismiss prompts.
    if (status === ReviewStatus.REJECTED) {
      setHidePrompt({ kind: "single", reviewId });
      setHideReason(REVIEW_HIDE_REASONS[0].id);
      hideModal.show();
      return;
    }
    setOptimisticStatus((prev) => ({ ...prev, [reviewId]: status }));
    submitMutation({ _intent: "approve", reviewId });
  };

  const confirmHide = () => {
    if (!hidePrompt) return;

    if (hidePrompt.kind === "single") {
      setOptimisticStatus((prev) => ({ ...prev, [hidePrompt.reviewId]: ReviewStatus.REJECTED }));
      submitMutation({ _intent: "reject", reviewId: hidePrompt.reviewId, hideReason });
    } else {
      setOptimisticStatus((prev) => {
        const next = { ...prev };
        selectedIds.forEach((id) => {
          next[id] = ReviewStatus.REJECTED;
        });
        return next;
      });
      submitMutation({ _intent: "bulkReject", reviewIds: selectedIds, hideReason });
      setSelectedIds([]);
    }

    setHidePrompt(null);
    hideModal.hide();
  };

  const applyBulkAction = (
    intent: "bulkApprove" | "bulkReject" | "bulkDelete" | "bulkArchive" | "bulkUnarchive",
    confirmed = false,
  ) => {
    if (selectedIds.length === 0) return;

    // Deleting asks first. Found while testing writes on Verve Online: one click removed the
    // review with nothing in between, and the app has no way to bring a deleted review back.
    if (intent === "bulkDelete" && !confirmed) {
      setDeletePrompt({ kind: "bulk" });
      deleteModal.show();
      return;
    }

    // A reason is not something a merchant can skip by selecting several reviews at once.
    if (intent === "bulkReject") {
      setHidePrompt({ kind: "bulk" });
      setHideReason(REVIEW_HIDE_REASONS[0].id);
      hideModal.show();
      return;
    }

    // Archiving and restoring do not change a status — they move a review between the working
    // queue and the Archive, so it leaves whichever of the two is on screen.
    if (intent === "bulkDelete" || intent === "bulkArchive" || intent === "bulkUnarchive") {
      setOptimisticDeleted((prev) => {
        const next = { ...prev };
        selectedIds.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
    } else {
      setOptimisticStatus((prev) => {
        const next = { ...prev };
        selectedIds.forEach((id) => {
          next[id] = ReviewStatus.APPROVED;
        });
        return next;
      });
    }

    submitMutation({ _intent: intent, reviewIds: selectedIds });
  };

  const confirmDelete = () => {
    if (deletePrompt?.kind === "single") {
      const reviewId = deletePrompt.reviewId;
      setOptimisticDeleted((prev) => ({ ...prev, [reviewId]: true }));
      setSelectedIds((prev) => prev.filter((id) => id !== reviewId));
      submitMutation({ _intent: "delete", reviewId });
    } else if (deletePrompt?.kind === "bulk") {
      applyBulkAction("bulkDelete", true);
    }

    setDeletePrompt(null);
    deleteModal.hide();
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      // A plain anchor would let App Bridge route this as an in-app navigation instead of a
      // download, leaving the iframe on the raw CSV. Fetching the bytes and driving a synthetic
      // object-URL anchor keeps it inside the iframe's own JS context.
      const response = await fetch("/app/reviews/export");
      if (!response.ok) throw new Error("Export failed.");

      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "reviews-export.csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    } catch {
      if (!showToast("Export failed. Please try again.", { isError: true })) {
        setInlineResult({ ok: false, text: "Export failed. Please try again." });
      }
    } finally {
      setIsExporting(false);
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (effectiveReviews.length === 0) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

    event.preventDefault();
    const currentIndex = effectiveReviews.findIndex((review) => review.id === selectedReviewId);
    const safeIndex = currentIndex < 0 ? 0 : currentIndex;
    const nextIndex =
      event.key === "ArrowDown"
        ? Math.min(safeIndex + 1, effectiveReviews.length - 1)
        : Math.max(safeIndex - 1, 0);

    setSelectedReviewId(effectiveReviews[nextIndex].id);
  };

  const selectedRows = effectiveReviews.filter((review) => selectedIds.includes(review.id));
  const allSelectedApproved =
    selectedRows.length > 0 && selectedRows.every((review) => review.status === ReviewStatus.APPROVED);
  const allSelectedRejected =
    selectedRows.length > 0 && selectedRows.every((review) => review.status === ReviewStatus.REJECTED);

  const columns: TableColumn<(typeof effectiveReviews)[number]>[] = [
    {
      key: "customer",
      header: "Customer",
      width: "9rem",
      hideOnNarrow: true,
      render: (review) => (
        <span className={styles.customerCell}>
          <span className={styles.ellipsis}>{review.reviewerName}</span>
          {review.verifiedPurchase ? <span className={styles.verifiedNote}>Verified buyer</span> : null}
        </span>
      ),
    },
    {
      key: "rating",
      header: "Rating",
      width: "6rem",
      // Sheds at phone width, where six rem of stars was leaving the review itself about
      // ninety pixels and truncating every title to three words. The rating is still on the
      // row — see the meta line inside the Review cell.
      hideOnNarrow: true,
      render: (review) => <StarRating value={review.rating} size={13} tone="rating" />,
    },
    {
      key: "review",
      header: "Review",
      render: (review) => (
        <>
          <p className={review.title ? styles.rowTitle : `${styles.rowTitle} ${styles.rowTitleEmpty}`}>
            {review.title ?? "No title provided"}
          </p>
          {/* The rating and the author, for widths where their own columns have been shed.
              Hidden above that width so neither appears on the row twice. */}
          <span className={styles.rowMeta}>
            <StarRating value={review.rating} size={12} tone="rating" />
            <span className={styles.rowAuthorName}>
              {review.reviewerName}
              {review.verifiedPurchase ? " · Verified buyer" : ""}
            </span>
          </span>
          {review.content ? <p className={styles.rowPreview}>{review.content}</p> : null}
          {review.featured || review.media.length > 0 || review.reply ? (
            <p className={styles.rowSignals}>
              {review.featured ? (
                <span className={`${styles.rowSignal} ${styles.rowSignalBrand}`} title="Featured">
                  <FeaturedIcon />
                </span>
              ) : null}
              {review.media.length > 0 ? (
                <span
                  className={styles.rowSignal}
                  title={`${review.media.length} photo or video attachment${review.media.length === 1 ? "" : "s"}`}
                >
                  <MediaIcon />
                  {review.media.length}
                </span>
              ) : null}
              {review.reply ? (
                <span className={`${styles.rowSignal} ${styles.rowSignalBrand}`} title="Replied">
                  <ReplyIcon />
                </span>
              ) : null}
            </p>
          ) : null}
        </>
      ),
    },
    {
      key: "product",
      header: "Product",
      width: "16%",
      // Sheds before Customer: the detail panel open beside the table already names the
      // product, so this is the column a merchant least needs duplicated.
      hideOnCramped: true,
      // Interactive so a click on the link does not also open the review beside it.
      interactive: true,
      render: (review) =>
        review.productId ? (
          <AppLink className={styles.productLink} to={`/app/products/${review.productId}`}>
            <span className={styles.ellipsis}>
              {review.productTitle ?? review.product?.name ?? "Unassigned product"}
            </span>
          </AppLink>
        ) : (
          <span className={styles.ellipsis}>{review.productTitle ?? review.product?.name ?? "Unassigned product"}</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      width: "7rem",
      render: (review) => (
        <s-badge tone={REVIEW_STATUS_TONE[review.status]}>{REVIEW_STATUS_LABEL[review.status]}</s-badge>
      ),
    },
    {
      key: "date",
      header: "Date",
      width: "5rem",
      // Sheds with Customer rather than surviving to the narrowest width. On a phone the three
      // columns worth keeping are the rating, the review itself and the verdict; a date the
      // merchant can read in the panel is not worth the review text it was costing. Measured
      // at 390px: with Date present the Review column collapsed to nothing.
      hideOnNarrow: true,
      render: (review) => <span className={styles.dateCell}>{formatShortDate(review.createdAt)}</span>,
    },
  ];

  const hideModalHeading =
    hidePrompt?.kind === "bulk"
      ? `Hide ${formatCount(selectedIds.length)} review${selectedIds.length === 1 ? "" : "s"}`
      : "Hide review";

  return (
    <>
      <s-page heading="Reviews" inlineSize="large">
        {/* Page actions sit in the content, not in s-page's header.
            In the polaris-2.js build this app loads, s-page renders only `accessory`,
            `supplementalStart`, `aside` and a default slot — the `primaryAction` and
            `secondaryActions` its React types describe do not exist on it, so a button slotted
            there silently lands in the body instead. Verified by reading the live shadow root;
            see docs/REDESIGN_ROLLOUT.md. This row is an app-owned container holding Polaris
            buttons, which is not the same as an app-owned button. */}
        <div className={styles.pageIntro}>
          <s-paragraph color="subdued">
            Read what customers said, decide what goes on your storefront, and answer.
          </s-paragraph>
          {/* Three direct controls, not a menu.
              s-menu is unusable for required actions in the Polaris build this app loads: it
              renders only its s-button children (an s-link was dropped silently, which is how
              "Import reviews" went missing), and its items never reach the accessibility tree
              in a headless Chromium at all, because opening it depends on the commandFor
              invoker API. An action a merchant needs cannot sit behind that. */}
          <div className={styles.pageActions}>
            {/* An s-button with href is a real <a role="link"> in its shadow root, so this
                navigates like a link — focusable, announced as a link, openable in a new tab —
                while matching the buttons beside it. */}
            <s-button variant="secondary" href={`/app/settings/import${appContextSearch(location.search)}`}>
              Import reviews
            </s-button>
            <s-button
              variant="secondary"
              {...(isExporting ? { loading: true } : {})}
              onClick={() => void handleExport()}
            >
              Export reviews
            </s-button>
            <s-button variant="primary" onClick={() => navigate(`/app/reviews/new${appContextSearch(location.search)}`)}>
              Add review
            </s-button>
          </div>
        </div>

        {inlineResult ? (
          <s-banner tone={inlineResult.ok ? "success" : "critical"}>
            {inlineResult.text}
          </s-banner>
        ) : null}
        {/* No banner for a failed load: the error state that replaces the table says the same
            thing and offers a retry, and two role="alert" regions for one failure is one more
            than a screen reader should have to hear. The banner above is for action results. */}

        <WorkspaceTabs
          tabs={REVIEW_WORKSPACE_TABS}
          currentPath={location.pathname}
          search={appContextSearch(location.search)}
          ariaLabel="Reviews workspace"
        />

        <s-section>
          <div className={styles.toolbar}>
            {/* Counts beside each label, so the size of the pending queue is visible without
                clicking into it. Rendered at zero too: there, "0" is a fact the query returned. */}
            <div className={styles.statusTabs} role="group" aria-label="Filter reviews by status">
              {STATUS_FILTER_OPTIONS.map((option) => {
                const isActive = option.archive ? isArchiveView : !isArchiveView && initialStatus === option.value;

                return (
                  <button
                    key={option.archive ? "archive" : option.value || "all"}
                    type="button"
                    className={`${styles.statusTab} ${isActive ? styles.statusTabActive : ""}`}
                    aria-pressed={isActive}
                    onClick={() =>
                      updateQuery(
                        option.archive
                          ? { archived: "1", status: undefined }
                          : { status: option.value || undefined, archived: undefined },
                      )
                    }
                  >
                    {option.label}
                    <span className={styles.statusTabCount}>
                      {formatCount(option.archive ? statusCounts.archived : statusCountFor(option.value))}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className={styles.toolbarRight}>
              <div className={styles.searchField}>
                <s-search-field
                  label="Search reviews"
                  labelAccessibilityVisibility="exclusive"
                  name="search"
                  placeholder="Search reviews, customers, or text"
                  value={searchInput}
                  onInput={(event) => setSearchInput((event.target as HTMLInputElement).value)}
                />
              </div>

              <s-button commandFor={FILTERS_MENU} variant="secondary" icon="filter">
                {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : "Filters"}
              </s-button>
            </div>
          </div>

          <s-popover id={FILTERS_MENU} inlineSize="320px">
            {/* App-owned layout rather than s-box + s-stack: both hosts lay out as
                display: contents in this Polaris build, which collapsed the summary box in the
                review panel onto the rows below it. */}
            <div className={styles.filtersPanel}>
                <s-select
                  label="Rating"
                  name="rating"
                  value={initialRating}
                  onChange={(event) => updateQuery({ rating: (event.target as HTMLSelectElement).value || undefined })}
                >
                  <s-option value="">Any rating</s-option>
                  <s-option value="5">5 stars</s-option>
                  <s-option value="4">4 stars</s-option>
                  <s-option value="3">3 stars</s-option>
                  <s-option value="2">2 stars</s-option>
                  <s-option value="1">1 star</s-option>
                </s-select>

                <s-text-field
                  label="Product"
                  name="product"
                  value={initialProduct}
                  placeholder="Any product"
                  onChange={(event) => updateQuery({ product: (event.target as HTMLInputElement).value || undefined })}
                />

                <s-date-field
                  label="From"
                  name="dateFrom"
                  value={initialDateFrom}
                  onChange={(event) => updateQuery({ dateFrom: (event.target as HTMLInputElement).value || undefined })}
                />
                <s-date-field
                  label="To"
                  name="dateTo"
                  value={initialDateTo}
                  onChange={(event) => updateQuery({ dateTo: (event.target as HTMLInputElement).value || undefined })}
                />

                <s-checkbox
                  label="Verified buyers only"
                  name="verifiedPurchase"
                  checked={initialVerifiedPurchase}
                  onChange={(event) => updateQuery({ verifiedPurchase: (event.target as HTMLInputElement).checked })}
                />

                <s-select
                  label="Sort"
                  name="sort"
                  value={initialSort}
                  onChange={(event) =>
                    updateQuery({
                      sort: (event.target as HTMLSelectElement).value === "helpful" ? "helpful" : undefined,
                    })
                  }
                >
                  <s-option value="newest">Newest first</s-option>
                  <s-option value="helpful">Most helpful first</s-option>
                </s-select>

                {activeFilterCount > 0 ? (
                  <s-button
                    variant="tertiary"
                    onClick={() =>
                      updateQuery({
                        rating: undefined,
                        product: undefined,
                        dateFrom: undefined,
                        dateTo: undefined,
                        verifiedPurchase: undefined,
                        sort: undefined,
                      })
                    }
                  >
                    Clear filters
                  </s-button>
                ) : null}
            </div>
          </s-popover>

          {/* The bulk bar takes the results row's place rather than appearing above it, so
              selecting rows does not push the table down. */}
          {/* Announced, not just drawn: the skeleton below is aria-hidden, so without this a
              screen-reader user gets silence while the queue reloads. */}
          <p className={styles.loadingStatus} role="status" aria-live="polite">
            {isLoading ? "Refreshing reviews…" : ""}
          </p>

          <div className={styles.resultsBar}>
            {selectedIds.length > 0 ? (
              <>
                <span className={styles.selectionCount}>
                  {formatCount(selectedIds.length)} selected
                </span>
                <s-button
                  variant="secondary"
                  {...(isMutating || allSelectedApproved ? { disabled: true } : {})}
                  onClick={() => applyBulkAction("bulkApprove")}
                >
                  Approve
                </s-button>
                <s-button
                  variant="secondary"
                  {...(isMutating || allSelectedRejected ? { disabled: true } : {})}
                  onClick={() => applyBulkAction("bulkReject")}
                >
                  Reject
                </s-button>
                <s-button
                  variant="secondary"
                  {...(isMutating ? { disabled: true } : {})}
                  onClick={() => applyBulkAction(isArchiveView ? "bulkUnarchive" : "bulkArchive")}
                >
                  {isArchiveView ? "Restore" : "Archive"}
                </s-button>
                <s-button
                  variant="tertiary"
                  tone="critical"
                  {...(isMutating ? { disabled: true } : {})}
                  onClick={() => applyBulkAction("bulkDelete")}
                >
                  Delete
                </s-button>
                <s-button variant="tertiary" {...(isMutating ? { disabled: true } : {})} onClick={() => setSelectedIds([])}>
                  Clear selection
                </s-button>
              </>
            ) : (
              <p className={styles.resultsCount}>
                {/* Silent when the load failed: the counts come from the same query that did
                    not return, so "Showing 1–0 of 83" is a number the app cannot stand behind. */}
                {error
                  ? ""
                  : totalCount === 0
                    ? "No reviews yet."
                    : `Showing ${formatCount(rangeStart)}–${formatCount(rangeEnd)} of ${formatCount(totalCount)} review${totalCount === 1 ? "" : "s"}`}
              </p>
            )}
          </div>

          {error ? (
            <div className={styles.errorState} role="alert">
              <h2 className={styles.errorStateTitle}>Unable to load reviews</h2>
              <p className={styles.errorStateText}>{error}</p>
              {/* Revalidate rather than reload the document: a reload inside the embedded
                  iframe costs the whole app boot, and the only thing that failed is this
                  route's loader. */}
              <s-button
                variant="secondary"
                {...(revalidator.state === "loading" ? { loading: true } : {})}
                onClick={() => revalidator.revalidate()}
              >
                Try again
              </s-button>
            </div>
          ) : isLoading ? (
            <div className={styles.skeletonList} aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className={styles.skeletonRow} />
              ))}
            </div>
          ) : effectiveReviews.length === 0 ? (
            <div className={styles.emptyState}>
              <h2 className={styles.emptyTitle}>No reviews match these filters</h2>
              <p className={styles.emptyBody}>
                Try a broader rating or date range, or clear the filters to see the whole queue.
              </p>
              <s-button
                variant="secondary"
                onClick={() => {
                  setSearchInput("");
                  setSearchParams(new URLSearchParams());
                }}
              >
                Clear filters
              </s-button>
            </div>
          ) : (
            <div className={`${styles.split} ${selectedReview ? styles.splitWithDetail : ""}`}>
              {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- delegates
                  ArrowUp/ArrowDown from the already-focusable rows below; never a focus target
                  itself. */}
              <div className={styles.listColumn} onKeyDown={onListKeyDown}>
                <Table
                  rows={effectiveReviews}
                  columns={columns}
                  getRowKey={(review) => review.id}
                  ariaLabel="Reviews"
                  maxHeight="46rem"
                  activeRowKey={selectedReviewId}
                  onActivateRow={setSelectedReviewId}
                  selection={{
                    selectedKeys: selectedIds,
                    onToggleRow: (reviewId, checked) =>
                      setSelectedIds((prev) =>
                        checked ? (prev.includes(reviewId) ? prev : [...prev, reviewId]) : prev.filter((id) => id !== reviewId),
                      ),
                    onToggleAll: (checked) => setSelectedIds(checked ? effectiveReviews.map((review) => review.id) : []),
                    rowLabel: (review) => `Select the review from ${review.reviewerName}`,
                    allLabel: "Select every review on this page",
                    disabled: isLoading || isMutating,
                  }}
                />
              </div>

              {selectedReview ? (
                <>
                  <button
                    type="button"
                    className={styles.scrim}
                    aria-label="Close review details"
                    onClick={() => setSelectedReviewId(null)}
                  />
                  <ReviewDetailPanel
                    key={selectedReview.id}
                    review={selectedReview}
                    aiSummary={aiSummaries[selectedReview.productId]}
                    deletedMediaIds={optimisticDeletedMediaIds}
                    isMutating={isMutating}
                    isReplySaving={isReplySaving}
                    isDraftingReply={isDraftingReply}
                    openReplyEditor={focusReplyEditor && selectedReview.id === focusReviewId}
                    editHref={`/app/reviews/${selectedReview.id}/edit${appContextSearch(location.search)}`}
                    replyDraft={replyDraft}
                    onReplyDraftChange={setReplyDraft}
                    onClose={() => setSelectedReviewId(null)}
                    onApprove={() => applySingleStatus(selectedReview.id, ReviewStatus.APPROVED)}
                    onReject={() => applySingleStatus(selectedReview.id, ReviewStatus.REJECTED)}
                    onToggleArchive={() =>
                      submitMutation({
                        _intent: selectedReview.archivedAt ? "unarchive" : "archive",
                        reviewId: selectedReview.id,
                      })
                    }
                    onToggleFeatured={() =>
                      submitMutation({
                        _intent: selectedReview.featured ? "unfeature" : "feature",
                        reviewId: selectedReview.id,
                      })
                    }
                    onDelete={() => {
                      setDeletePrompt({ kind: "single", reviewId: selectedReview.id });
                      deleteModal.show();
                    }}
                    onSaveReply={(reply) => {
                      const trimmed = reply.trim();
                      setOptimisticReply((prev) => ({ ...prev, [selectedReview.id]: trimmed }));
                      setOptimisticRepliedAt((prev) => ({ ...prev, [selectedReview.id]: new Date() }));
                      submitMutation({
                        _intent: selectedReview.reply ? "replyUpdate" : "replyCreate",
                        reviewId: selectedReview.id,
                        reply: trimmed,
                      });
                    }}
                    onDeleteReply={() => {
                      setOptimisticReply((prev) => ({ ...prev, [selectedReview.id]: null }));
                      setOptimisticRepliedAt((prev) => ({ ...prev, [selectedReview.id]: null }));
                      submitMutation({ _intent: "replyDelete", reviewId: selectedReview.id });
                    }}
                    onDraftReply={(existingDraft: string, tone: AiReplyTone) =>
                      submitMutation({
                        _intent: "draftReply",
                        reviewId: selectedReview.id,
                        existingDraft,
                        replyTone: tone,
                      })
                    }
                    onDeleteMedia={(mediaId) => {
                      setOptimisticDeletedMediaIds((prev) => ({ ...prev, [mediaId]: true }));
                      submitMutation({ _intent: "deleteMedia", mediaId });
                    }}
                  />
                </>
              ) : null}
            </div>
          )}

          {error ? null : (
          <div className={styles.pagination}>
            <s-button
              variant="secondary"
              icon="chevron-left"
              {...(cursorHistory.length === 0 || isLoading || isMutating ? { disabled: true } : {})}
              onClick={goToPreviousPage}
            >
              Previous
            </s-button>
            <p className={styles.pageInfo}>
              Page {formatCount(currentPage)} of {formatCount(totalPages)}
            </p>
            <s-button
              variant="secondary"
              icon="chevron-right"
              {...(!hasMore || !nextCursor || isLoading || isMutating ? { disabled: true } : {})}
              onClick={goToNextPage}
            >
              Next
            </s-button>
          </div>
          )}
        </s-section>

        <p className={styles.importNote}>
          Moving from another reviews app? <AppLink to="/app/settings/import">Import your reviews</AppLink> with a dry
          run first.
        </p>
      </s-page>

      {/* Hiding records why. A fixed list rather than free text, because this is an
          accountability record: it has to be aggregatable and auditable, and "spam lol" is
          neither. */}
      {/* Actions last, in an app-owned row — see QuestionsScreen for why the modal's own
          action slots cannot be relied on in this Polaris build. */}
      <s-modal id={HIDE_MODAL} heading={hideModalHeading} onHide={() => setHidePrompt(null)}>
        <s-select
          label="Reason for hiding"
          name="hideReason"
          value={hideReason}
          details="Recorded with the review for your own records. It is never shown to customers or on your storefront."
          onChange={(event) => setHideReason((event.target as HTMLSelectElement).value as ReviewHideReasonId)}
        >
          {REVIEW_HIDE_REASONS.map((reason) => (
            <s-option key={reason.id} value={reason.id}>
              {reason.label}
            </s-option>
          ))}
        </s-select>

        <div className={styles.modalActions}>
          <s-button onClick={() => hideModal.hide()}>Cancel</s-button>
          <s-button variant="primary" tone="critical" onClick={confirmHide}>
            Hide
          </s-button>
        </div>
      </s-modal>

      <s-modal
        id={DELETE_MODAL}
        heading={deletePrompt?.kind === "bulk" ? deleteBulkHeading(selectedIds.length) : "Delete this review?"}
        onHide={() => setDeletePrompt(null)}
      >
        <p className={styles.modalText}>
          {deletePrompt?.kind === "bulk" ? "They are" : "It is"} removed from your storefront and from every list
          here, and cannot be brought back from the app. To take a review off your storefront but keep it, reject or
          archive it instead.
        </p>
        <div className={styles.modalActions}>
          <s-button onClick={() => deleteModal.hide()}>Cancel</s-button>
          <s-button variant="primary" tone="critical" onClick={confirmDelete}>
            Delete
          </s-button>
        </div>
      </s-modal>
    </>
  );
}

function deleteBulkHeading(count: number) {
  return count === 1 ? "Delete 1 review?" : `Delete ${count} reviews?`;
}
