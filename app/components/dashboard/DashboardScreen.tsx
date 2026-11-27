import { useMemo } from "react";
import { Link as RouterLink, useFetcher, useLocation, useNavigation, useRevalidator } from "react-router";

import { StarRating } from "../reviews/StarRating";
import styles from "../../styles/app.dashboard.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";
import { OVERALL_STATUS_SUMMARY } from "../../services/trustCertification.presentation";

/**
 * Exactly what app/routes/app._index.tsx's loader returns.
 *
 * Every field below is a real, already-computed fact from the merchant's own data. Nothing on
 * this screen is derived from anything that is not in here, because the one thing a dashboard
 * must never do is put a number in front of a merchant that the app cannot stand behind.
 */
export interface DashboardScreenData {
  storeName: string;
  stats: {
    totalReviews: number;
    publishedReviews: number;
    pendingReviews: number;
    averageRating: number;
    verifiedReviews: number;
    autoPublishedToday: number;
    heldByRules: number;
    ratingCounts: { 5: number; 4: number; 3: number; 2: number; 1: number };
    recentReviews: Array<{
      id: string;
      rating: number;
      status: string;
      reviewerName: string | null;
      title: string | null;
      productTitle?: string | null;
      product?: { id: string; name: string | null } | null;
      createdAt: Date | string;
    }>;
  };
  requestStats: {
    totalCount: number;
    sent: number;
    completed: number;
    completionRate: number;
    scheduled: number;
    pending: number;
  };
  storeAiSummary: { summary: string | null } | string | null;
  productCoverage: { totalProducts: number; withoutReviews: number };
  setupGuide: Array<{ key: string; label: string; description: string; href: string; done: boolean }>;
  trust: {
    status: string;
    verifiedReviewCount: number;
    verifiedAverageRating: number;
  };
  automation: { isApproved: boolean; isLive: boolean; canUse: boolean; isEnabled: boolean };
}

const formatCount = (value: number) => new Intl.NumberFormat("en").format(value);

const formatDate = (value: Date | string) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(value));

/** One decimal, and only when there is something to average. */
const formatRating = (value: number) => (value > 0 ? value.toFixed(1) : "—");

const STATUS_LABEL: Record<string, string> = {
  APPROVED: "Approved",
  PENDING: "Pending",
  REJECTED: "Rejected",
};

const TRUST_LABEL: Record<string, string> = {
  certified: "Certified",
  pending: "In progress",
  at_risk: "At risk",
  paused: "Paused",
  not_certified: "Not certified",
  needs_permission: "Needs permission",
};

const TRUST_TONE: Record<string, "success" | "warning" | "critical" | "neutral" | "info"> = {
  certified: "success",
  pending: "info",
  at_risk: "warning",
  paused: "neutral",
  not_certified: "neutral",
  needs_permission: "warning",
};

export function DashboardScreen({ data }: { data: DashboardScreenData }) {
  const { storeName, stats, requestStats, storeAiSummary, productCoverage, setupGuide, trust, automation } = data;

  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();

  // The route's one action. Note it posts `intent`, not `_intent` — this route predates that
  // convention and the field name is part of the contract, so it stays as it is.
  const trustFetcher = useFetcher<{ ok: boolean; error?: string }>();
  const isRechecking = trustFetcher.state !== "idle";

  const isLoading = navigation.state === "loading" || revalidator.state === "loading";

  const incompleteSetup = useMemo(() => setupGuide.filter((item) => !item.done), [setupGuide]);

  /**
   * A fresh store leads with the setup guide, not with five tiles reading zero.
   *
   * Carried over deliberately from the screen this replaces: a wall of 0s and 0% is not an
   * introduction, and a merchant who has just installed the app needs a first step rather than
   * a scoreboard of things they have not done yet.
   */
  const leadWithSetup = stats.totalReviews === 0 && incompleteSetup.length > 0;

  const aiSummaryText =
    typeof storeAiSummary === "string" ? storeAiSummary : storeAiSummary?.summary ?? null;

  const verifiedShare =
    stats.publishedReviews > 0 ? Math.round((stats.verifiedReviews / stats.publishedReviews) * 100) : null;

  /**
   * Only things a merchant can actually act on, and only when there is something to act on.
   *
   * Each row is a real count with a destination that arrives already filtered. An empty
   * "Needs attention" card that always renders would train merchants to ignore the one place
   * that is supposed to interrupt them, so when all of these are zero the whole section goes.
   */
  const attention = [
    stats.pendingReviews > 0 && {
      key: "pending",
      count: stats.pendingReviews,
      label: stats.pendingReviews === 1 ? "review awaiting moderation" : "reviews awaiting moderation",
      href: "/app/reviews?status=PENDING",
      cta: "Moderate",
      tone: "warning" as const,
    },
    stats.heldByRules > 0 && {
      key: "held",
      count: stats.heldByRules,
      label: stats.heldByRules === 1 ? "review held by your rules" : "reviews held by your rules",
      href: "/app/reviews?status=PENDING",
      cta: "Review",
      tone: "info" as const,
    },
    requestStats.pending > 0 && {
      key: "requests",
      count: requestStats.pending,
      label: requestStats.pending === 1 ? "request waiting to send" : "requests waiting to send",
      href: "/app/requests",
      cta: "Open requests",
      tone: "info" as const,
    },
  ].filter(Boolean) as Array<{
    key: string;
    count: number;
    label: string;
    href: string;
    cta: string;
    tone: "warning" | "info";
  }>;

  const ratingTotal = ([5, 4, 3, 2, 1] as const).reduce((sum, star) => sum + stats.ratingCounts[star], 0);
  const distributionMax = Math.max(...([5, 4, 3, 2, 1] as const).map((star) => stats.ratingCounts[star]), 1);

  return (
    <s-page heading={`Good day, ${storeName}`} inlineSize="large">
      {/* Page actions live in the content: in the polaris-2.js build this app loads, s-page
          renders only `accessory`, `supplementalStart`, `aside` and a default slot. See
          docs/REDESIGN_ROLLOUT.md. */}
      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          {stats.totalReviews === 0
            ? "No reviews yet. Collect your first one and this becomes your storefront's social proof."
            : `${formatCount(stats.publishedReviews)} of ${formatCount(stats.totalReviews)} reviews are live on your storefront.`}
        </s-paragraph>
        <div className={styles.pageActions}>
          <s-button variant="secondary" href={`/app/widgets${appContextSearch(location.search)}`}>
            Widgets
          </s-button>
          <s-button variant="primary" href={`/app/requests${appContextSearch(location.search)}`}>
            Send review requests
          </s-button>
        </div>
      </div>

      <p className={styles.loadingStatus} role="status" aria-live="polite">
        {isLoading ? "Refreshing your dashboard…" : ""}
      </p>

      {/* No Reviews workspace tabs here. They belong to Reviews, Requests and Questions; on
          the Dashboard they offered three tabs, none of them the page the merchant was on, which is
          a navigation that says "you are elsewhere". Found in the real admin. */}

      {leadWithSetup ? <SetupGuide items={incompleteSetup} /> : null}

      {attention.length > 0 ? (
        <s-section>
          <h2 className={styles.sectionTitle}>Needs your attention</h2>
          <ul className={styles.attentionList}>
            {attention.map((item) => (
              <li key={item.key} className={styles.attentionItem}>
                <span className={`${styles.attentionCount} ${item.tone === "warning" ? styles.attentionCountWarning : ""}`}>
                  {formatCount(item.count)}
                </span>
                <span className={styles.attentionLabel}>{item.label}</span>
                <s-button variant="secondary" href={`${item.href}`}>
                  {item.cta}
                </s-button>
              </li>
            ))}
          </ul>
        </s-section>
      ) : null}

      {!leadWithSetup ? (
        <s-section>
          <div className={styles.metricGrid}>
            <Metric
              label="Average rating"
              value={formatRating(stats.averageRating)}
              detail={stats.publishedReviews > 0 ? `across ${formatCount(stats.publishedReviews)} published` : "no published reviews yet"}
              accent
            >
              {stats.averageRating > 0 ? <StarRating value={Math.round(stats.averageRating)} size={14} /> : null}
            </Metric>

            <Metric
              label="Total reviews"
              value={formatCount(stats.totalReviews)}
              // The remainder is named too. "83 · 59 published · 16 pending" left eight reviews
              // unaccounted for in the real admin — the rejected ones. They are counted as the
              // difference rather than fetched, and called "not shown", which is true of every
              // review that is neither published nor waiting, whatever its exact status.
              detail={[
                `${formatCount(stats.publishedReviews)} published`,
                `${formatCount(stats.pendingReviews)} pending`,
                stats.totalReviews - stats.publishedReviews - stats.pendingReviews > 0
                  ? `${formatCount(stats.totalReviews - stats.publishedReviews - stats.pendingReviews)} not shown`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            />

            {/* Shown only when there is a denominator. A "0% verified" on a store with no
                published reviews describes nothing. */}
            <Metric
              label="Verified purchases"
              value={verifiedShare === null ? "—" : `${verifiedShare}%`}
              detail={
                verifiedShare === null
                  ? "needs published reviews"
                  : `${formatCount(stats.verifiedReviews)} of ${formatCount(stats.publishedReviews)}`
              }
            />

            {/* completionRate is a FRACTION (completed / sent), not a percent — see
                review-request.server.ts's getRequestStats. Rendering it directly showed 0% on
                a store whose real completion was 39%. */}
            <Metric
              label="Request completion"
              value={requestStats.sent > 0 ? `${Math.round(requestStats.completionRate * 100)}%` : "—"}
              detail={
                requestStats.sent > 0
                  ? `${formatCount(requestStats.completed)} of ${formatCount(requestStats.sent)} sent`
                  : "no requests sent yet"
              }
            />
          </div>
        </s-section>
      ) : null}

      <div className={styles.columns}>
        <div className={styles.column}>
          {stats.publishedReviews > 0 ? (
            <s-section>
              <h2 className={styles.sectionTitle}>Rating distribution</h2>
              <p className={styles.sectionNote}>Across published reviews — what shoppers actually see.</p>
              <ul className={styles.distribution}>
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count = stats.ratingCounts[star];
                  // Share of the rated population, not of publishedReviews. The two are the
                  // same number in production — ratingCounts is APPROVED-scoped — but dividing
                  // by a separate count means any drift between them renders as percentages
                  // summing to more than 100, which is what a stale fixture produced here.
                  const share = ratingTotal > 0 ? Math.round((count / ratingTotal) * 100) : 0;
                  return (
                    <li
                      key={star}
                      className={styles.distributionRow}
                      aria-label={`${star} star${star === 1 ? "" : "s"}: ${formatCount(count)} reviews, ${share}%`}
                    >
                      <span className={styles.distributionStar} aria-hidden="true">
                        {star} <span aria-hidden="true">★</span>
                      </span>
                      <span className={styles.distributionTrack}>
                        {/* Bar width is share of the largest bucket so the shape is readable;
                            the number beside it is the real count, never the scaled one. */}
                        <span
                          aria-hidden="true"
                          className={styles.distributionBar}
                          style={{ width: `${Math.round((count / distributionMax) * 100)}%` }}
                        />
                      </span>
                      <span className={styles.distributionCount} aria-hidden="true">
                        {formatCount(count)}
                        <span className={styles.distributionShare}>{share}%</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </s-section>
          ) : null}

          <s-section>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Recent reviews</h2>
              <RouterLink className={styles.inlineLink} to={`/app/reviews${appContextSearch(location.search)}`}>
                View all
              </RouterLink>
            </div>

            {stats.recentReviews.length === 0 ? (
              <div className={styles.emptyState}>
                <p className={styles.emptyTitle}>No reviews yet</p>
                <p className={styles.emptyBody}>
                  Reviews appear here as customers share their experience. Sending requests is the fastest way to
                  start.
                </p>
                <s-button variant="secondary" href={`/app/requests${appContextSearch(location.search)}`}>
                  Send review requests
                </s-button>
              </div>
            ) : (
              <ul className={styles.activityList}>
                {stats.recentReviews.map((review) => (
                  <li key={review.id} className={styles.activityItem}>
                    <StarRating value={review.rating} size={14} />
                    <div className={styles.activityBody}>
                      <p className={styles.activityTitle}>
                        {review.title || review.reviewerName || "Anonymous"}
                      </p>
                      <p className={styles.activityMeta}>
                        {review.productTitle ?? review.product?.name ?? "Unassigned product"} ·{" "}
                        {formatDate(review.createdAt)}
                      </p>
                    </div>
                    <s-badge tone={review.status === "APPROVED" ? "success" : review.status === "REJECTED" ? "critical" : "warning"}>
                      {STATUS_LABEL[review.status] ?? review.status}
                    </s-badge>
                  </li>
                ))}
              </ul>
            )}
          </s-section>
        </div>

        <div className={styles.column}>
          <s-section>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Review requests</h2>
              <RouterLink className={styles.inlineLink} to={`/app/requests${appContextSearch(location.search)}`}>
                Open
              </RouterLink>
            </div>
            <dl className={styles.statList}>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Scheduled</dt>
                <dd className={styles.statValue}>{formatCount(requestStats.scheduled)}</dd>
              </div>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Sent</dt>
                <dd className={styles.statValue}>{formatCount(requestStats.sent)}</dd>
              </div>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Completed</dt>
                <dd className={styles.statValue}>{formatCount(requestStats.completed)}</dd>
              </div>
            </dl>

            {/* Said plainly rather than shown as an enabled-looking control. The automation is
                gated on a real deliberate switch, not on the merchant's plan alone. */}
            {!automation.isLive ? (
              <p className={styles.sectionNote}>Automatic requests from orders are not switched on yet.</p>
            ) : !automation.canUse ? (
              <p className={styles.sectionNote}>Automatic requests are a Pro feature.</p>
            ) : !automation.isEnabled ? (
              <p className={styles.sectionNote}>Automatic requests are available but turned off.</p>
            ) : null}
          </s-section>

          <s-section>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Trust certification</h2>
              <RouterLink className={styles.inlineLink} to={`/app/settings/trust${appContextSearch(location.search)}`}>
                Details
              </RouterLink>
            </div>
            <div className={styles.trustRow}>
              <s-badge tone={TRUST_TONE[trust.status] ?? "neutral"}>
                {TRUST_LABEL[trust.status] ?? trust.status}
              </s-badge>
              {/* Preserved from the screen this replaces. The certification is cached and
                  refreshes itself in the background once stale, so this is for a merchant who
                  has just fixed something and does not want to wait for that. */}
              <s-button
                variant="tertiary"
                {...(isRechecking ? { loading: true } : {})}
                onClick={() => trustFetcher.submit({ intent: "recheck-trust" }, { method: "post" })}
              >
                Recheck
              </s-button>
            </div>
            {/* What the status means, in one line. The badge alone said "Not certified" with no
                hint of why; the Trust page's own summary sentence is the answer. */}
            {OVERALL_STATUS_SUMMARY[trust.status as keyof typeof OVERALL_STATUS_SUMMARY] ? (
              <p className={styles.trustSummary}>
                {OVERALL_STATUS_SUMMARY[trust.status as keyof typeof OVERALL_STATUS_SUMMARY]}
              </p>
            ) : null}

            {trustFetcher.data && !trustFetcher.data.ok ? (
              <s-banner tone="critical">{trustFetcher.data.error ?? "Unable to recheck."}</s-banner>
            ) : null}
            <dl className={styles.statList}>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Verified reviews</dt>
                <dd className={styles.statValue}>{formatCount(trust.verifiedReviewCount)}</dd>
              </div>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Verified average</dt>
                <dd className={styles.statValue}>{formatRating(trust.verifiedAverageRating)}</dd>
              </div>
            </dl>
          </s-section>

          {/* Only when the AI has actually produced one. No placeholder, no "generating…". */}
          {aiSummaryText ? (
            <s-section>
              <h2 className={styles.sectionTitle}>What customers are saying</h2>
              <p className={styles.aiSummary}>{aiSummaryText}</p>
              <p className={styles.sectionNote}>Synthesised by AI across your published reviews.</p>
            </s-section>
          ) : null}

          {productCoverage.totalProducts > 0 && productCoverage.withoutReviews > 0 ? (
            <s-section>
              <h2 className={styles.sectionTitle}>Product coverage</h2>
              <p className={styles.coverageValue}>
                {formatCount(productCoverage.totalProducts - productCoverage.withoutReviews)}
                <span className={styles.coverageOf}>of {formatCount(productCoverage.totalProducts)} products</span>
              </p>
              <p className={styles.sectionNote}>
                {formatCount(productCoverage.withoutReviews)} have no reviews yet.
              </p>
              <s-button variant="secondary" href={`/app/products${appContextSearch(location.search)}`}>
                See products
              </s-button>
            </s-section>
          ) : null}
        </div>
      </div>

      {!leadWithSetup && incompleteSetup.length > 0 ? <SetupGuide items={incompleteSetup} /> : null}
    </s-page>
  );
}

function Metric({
  label,
  value,
  detail,
  accent,
  children,
}: {
  label: string;
  value: string;
  detail: string;
  accent?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`${styles.metric} ${accent ? styles.metricAccent : ""}`}
      role="group"
      aria-label={`${label}: ${value}, ${detail}`}
    >
      <p className={styles.metricLabel}>{label}</p>
      <p className={styles.metricValue}>{value}</p>
      {children ? <div className={styles.metricExtra}>{children}</div> : null}
      <p className={styles.metricDetail}>{detail}</p>
    </div>
  );
}

function SetupGuide({ items }: { items: DashboardScreenData["setupGuide"] }) {
  return (
    <s-section>
      <h2 className={styles.sectionTitle}>Getting started</h2>
      <p className={styles.sectionNote}>
        Each step is checked off from something real you have done — there is nothing to mark complete by hand.
      </p>
      <ul className={styles.setupList}>
        {items.map((item) => (
          <li key={item.key} className={styles.setupItem}>
            <div className={styles.setupBody}>
              <p className={styles.setupLabel}>{item.label}</p>
              <p className={styles.setupDescription}>{item.description}</p>
            </div>
            <s-button variant="secondary" href={item.href}>
              Start
            </s-button>
          </li>
        ))}
      </ul>
    </s-section>
  );
}
