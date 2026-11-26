import { useLocation, useNavigation, useRevalidator, useSearchParams } from "react-router";

import { TrendChart, type TrendPoint } from "./TrendChart";
import { ANALYTICS_DATE_RANGES, type AnalyticsDateRange } from "../../services/analytics.shared";
import styles from "../../styles/app.analytics.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

/** Exactly what app/routes/app.analytics.tsx's loader returns. */
export interface AnalyticsScreenData {
  range: AnalyticsDateRange;
  reviewAnalytics: {
    totalReviews: number;
    averageRating: number;
    ratingCounts: Record<1 | 2 | 3 | 4 | 5, number>;
    statusCounts: { approved: number; pending: number; rejected: number };
    trend: TrendPoint[];
  };
  requestAnalytics: {
    totalRequests: number;
    sent: number;
    completed: number;
    completionRate: number;
    trend: TrendPoint[];
  };
  conversionInsights: {
    averageTimeToConversionHours: number | null;
    bySource: Array<{ source: string; sent: number; completed: number; completionRate: number }>;
    byDelayBucket: Array<{ bucket: string; sent: number; completed: number; completionRate: number }>;
  } | null;
  aiDigest: Array<{
    productId: string;
    productName: string;
    recommendation: string;
    positives: string[];
    negatives: string[];
    reviewCountUsed: number;
    generatedAt: Date | string;
  }> | null;
  canUseAnalytics: boolean;
}

const formatCount = (value: number) => new Intl.NumberFormat("en").format(value);
const formatRating = (value: number) => (value > 0 ? value.toFixed(1) : "—");

/** completionRate is a fraction everywhere in this codebase. Convert once, here. */
const formatRate = (fraction: number) => `${Math.round(fraction * 100)}%`;

const formatHours = (hours: number | null) => {
  if (hours === null) return "—";
  if (hours < 48) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)} days`;
};

const SOURCE_LABEL: Record<string, string> = {
  order: "Automatic (from orders)",
  manual: "Manual",
  csv: "CSV import",
};

export function AnalyticsScreen({ data }: { data: AnalyticsScreenData }) {
  const { range, reviewAnalytics, requestAnalytics, conversionInsights, aiDigest, canUseAnalytics } = data;

  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();

  const isLoading = navigation.state === "loading" || revalidator.state === "loading";

  /** The range already lives in the URL — the loader reads it from there. */
  const setRange = (next: string) => {
    const params = new URLSearchParams(searchParams);
    if (next === "30d") params.delete("range");
    else params.set("range", next);
    setSearchParams(params, { preventScrollReset: true });
  };

  const ratingTotal = ([5, 4, 3, 2, 1] as const).reduce((sum, star) => sum + reviewAnalytics.ratingCounts[star], 0);
  const distributionMax = Math.max(...([5, 4, 3, 2, 1] as const).map((s) => reviewAnalytics.ratingCounts[s]), 1);

  const rangeLabel = ANALYTICS_DATE_RANGES.find((option) => option.value === range)?.label ?? "Last 30 days";
  const hasAnyReviews = reviewAnalytics.totalReviews > 0;

  return (
    <s-page heading="Analytics" inlineSize="large">
      {/* Page actions live in the content: s-page renders no action slots in the polaris-2.js
          build this app loads. See docs/REDESIGN_ROLLOUT.md. */}
      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Everything below is counted from your own reviews and requests over the selected period.
        </s-paragraph>
        <div className={styles.pageActions}>
          <div className={styles.rangeField}>
            <s-select
              label="Date range"
              labelAccessibilityVisibility="exclusive"
              value={range}
              onChange={(event) => setRange((event.target as HTMLSelectElement).value)}
            >
              {ANALYTICS_DATE_RANGES.map((option) => (
                <s-option key={option.value} value={option.value}>
                  {option.label}
                </s-option>
              ))}
            </s-select>
          </div>
        </div>
      </div>

      <p className={styles.loadingStatus} role="status" aria-live="polite">
        {isLoading ? "Refreshing analytics…" : ""}
      </p>

      {/* No Reviews workspace tabs here. They belong to Reviews, Requests and Questions; on
          Analytics they offered three tabs, none of them the page the merchant was on, which is
          a navigation that says "you are elsewhere". Found in the real admin. */}

      <s-section>
        <div className={styles.metricGrid}>
          <Metric
            label="Reviews collected"
            value={formatCount(reviewAnalytics.totalReviews)}
            detail={rangeLabel.toLowerCase()}
            accent
          />
          <Metric
            label="Average rating"
            value={formatRating(reviewAnalytics.averageRating)}
            detail={hasAnyReviews ? "across approved reviews" : "no reviews in this period"}
          />
          <Metric
            label="Requests sent"
            value={formatCount(requestAnalytics.sent)}
            // totalRequests is scoped to the selected range by getRequestAnalytics — "in total"
            // said the opposite, and read "0 created in total" on a store with 55 requests.
            detail={`${formatCount(requestAnalytics.totalRequests)} created ${range === "all" ? "all time" : "in this period"}`}
          />
          {/* "—" rather than 0% when nothing was sent: a rate with a zero denominator
              describes nothing, and 0% reads as a failure that did not happen. */}
          <Metric
            label="Completion rate"
            value={requestAnalytics.sent > 0 ? formatRate(requestAnalytics.completionRate) : "—"}
            detail={
              requestAnalytics.sent > 0
                ? `${formatCount(requestAnalytics.completed)} of ${formatCount(requestAnalytics.sent)} sent`
                : "no requests sent in this period"
            }
          />
        </div>
      </s-section>

      <div className={styles.columns}>
        <div className={styles.column}>
          <s-section>
            <h2 className={styles.sectionTitle}>Reviews over time</h2>
            <p className={styles.sectionNote}>One point per day. Nothing is smoothed or estimated.</p>
            <TrendChart
              points={reviewAnalytics.trend}
              label="Reviews collected"
              emptyMessage={`No reviews were collected in this period.`}
            />
          </s-section>

          <s-section>
            <h2 className={styles.sectionTitle}>Requests over time</h2>
            <p className={styles.sectionNote}>Requests created each day.</p>
            <TrendChart
              points={requestAnalytics.trend}
              label="Requests created"
              emptyMessage="No requests were created in this period."
            />
          </s-section>

          {canUseAnalytics && conversionInsights ? (
            <s-section>
              <h2 className={styles.sectionTitle}>What converts</h2>
              <p className={styles.sectionNote}>
                Completion by how the request was created, and by how long it waited before sending.
              </p>

              {conversionInsights.bySource.length === 0 && conversionInsights.byDelayBucket.length === 0 ? (
                <p className={styles.sectionNote}>Not enough completed requests in this period to compare.</p>
              ) : (
                <>
                  {conversionInsights.bySource.length > 0 ? (
                    <ConversionTable
                      caption="By source"
                      rows={conversionInsights.bySource.map((row) => ({
                        key: row.source,
                        label: SOURCE_LABEL[row.source] ?? row.source,
                        sent: row.sent,
                        completed: row.completed,
                        rate: row.completionRate,
                      }))}
                    />
                  ) : null}

                  {conversionInsights.byDelayBucket.length > 0 ? (
                    <ConversionTable
                      caption="By delay"
                      rows={conversionInsights.byDelayBucket.map((row) => ({
                        key: row.bucket,
                        label: row.bucket,
                        sent: row.sent,
                        completed: row.completed,
                        rate: row.completionRate,
                      }))}
                    />
                  ) : null}
                </>
              )}
            </s-section>
          ) : null}
        </div>

        <div className={styles.column}>
          <s-section>
            <h2 className={styles.sectionTitle}>Rating distribution</h2>
            {ratingTotal === 0 ? (
              <p className={styles.sectionNote}>No rated reviews in this period.</p>
            ) : (
              <ul className={styles.distribution}>
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count = reviewAnalytics.ratingCounts[star];
                  const share = Math.round((count / ratingTotal) * 100);
                  return (
                    <li
                      key={star}
                      className={styles.distributionRow}
                      aria-label={`${star} star${star === 1 ? "" : "s"}: ${formatCount(count)} reviews, ${share}%`}
                    >
                      <span className={styles.distributionStar} aria-hidden="true">
                        {star} ★
                      </span>
                      <span className={styles.distributionTrack}>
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
            )}
          </s-section>

          <s-section>
            <h2 className={styles.sectionTitle}>Moderation</h2>
            <dl className={styles.statList}>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Approved</dt>
                <dd className={styles.statValue}>{formatCount(reviewAnalytics.statusCounts.approved)}</dd>
              </div>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Pending</dt>
                <dd className={styles.statValue}>{formatCount(reviewAnalytics.statusCounts.pending)}</dd>
              </div>
              <div className={styles.statRow}>
                <dt className={styles.statLabel}>Rejected</dt>
                <dd className={styles.statValue}>{formatCount(reviewAnalytics.statusCounts.rejected)}</dd>
              </div>
            </dl>
          </s-section>

          {canUseAnalytics && conversionInsights ? (
            <s-section>
              <h2 className={styles.sectionTitle}>Time to review</h2>
              <p className={styles.bigValue}>{formatHours(conversionInsights.averageTimeToConversionHours)}</p>
              <p className={styles.sectionNote}>
                {conversionInsights.averageTimeToConversionHours === null
                  ? "No request in this period has been completed yet."
                  : "Average between sending a request and the review arriving."}
              </p>
            </s-section>
          ) : null}

          {/* Said plainly, once, rather than as locked-looking controls scattered through the
              page. The free plan still gets every figure above — these two sections are the
              only Pro-gated parts of this screen. */}
          {!canUseAnalytics ? (
            <s-section>
              <h2 className={styles.sectionTitle}>Conversion insights are a Pro feature</h2>
              <p className={styles.sectionNote}>
                Pro adds what converts by source and delay, average time to review, and the AI digest across your
                products. Everything else on this page is included on your plan.
              </p>
              <div className={styles.upgradeRow}>
                <s-button variant="secondary" href={`/app/billing${appContextSearch(location.search)}`}>
                  Compare plans
                </s-button>
              </div>
            </s-section>
          ) : null}
        </div>
      </div>

      {canUseAnalytics && aiDigest && aiDigest.length > 0 ? (
        <s-section>
          <h2 className={styles.sectionTitle}>AI digest by product</h2>
          <p className={styles.sectionNote}>
            Synthesised from the reviews each product actually has. The count beside each one is how many were used.
          </p>
          <ul className={styles.digestList}>
            {aiDigest.map((entry) => (
              <li key={entry.productId} className={styles.digestItem}>
                <div className={styles.digestHead}>
                  <p className={styles.digestProduct}>{entry.productName}</p>
                  <s-badge>{`${formatCount(entry.reviewCountUsed)} reviews`}</s-badge>
                </div>
                <p className={styles.digestRecommendation}>{entry.recommendation}</p>
                <div className={styles.digestLists}>
                  {entry.positives.length > 0 ? (
                    <div>
                      <p className={styles.digestLabel}>Praised</p>
                      <ul className={styles.digestPoints}>
                        {entry.positives.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {entry.negatives.length > 0 ? (
                    <div>
                      <p className={styles.digestLabel}>Criticised</p>
                      <ul className={styles.digestPoints}>
                        {entry.negatives.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </s-section>
      ) : null}
    </s-page>
  );
}

function Metric({ label, value, detail, accent }: { label: string; value: string; detail: string; accent?: boolean }) {
  return (
    <div
      className={`${styles.metric} ${accent ? styles.metricAccent : ""}`}
      role="group"
      aria-label={`${label}: ${value}, ${detail}`}
    >
      <p className={styles.metricLabel}>{label}</p>
      <p className={styles.metricValue}>{value}</p>
      <p className={styles.metricDetail}>{detail}</p>
    </div>
  );
}

function ConversionTable({
  caption,
  rows,
}: {
  caption: string;
  rows: Array<{ key: string; label: string; sent: number; completed: number; rate: number }>;
}) {
  return (
    <table className={styles.conversionTable}>
      <caption className={styles.conversionCaption}>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{caption === "By source" ? "Source" : "Delay"}</th>
          <th scope="col" className={styles.numeric}>
            Sent
          </th>
          <th scope="col" className={styles.numeric}>
            Completed
          </th>
          <th scope="col" className={styles.numeric}>
            Rate
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}</th>
            <td className={styles.numeric}>{formatCount(row.sent)}</td>
            <td className={styles.numeric}>{formatCount(row.completed)}</td>
            <td className={styles.numeric}>{row.sent > 0 ? formatRate(row.rate) : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
