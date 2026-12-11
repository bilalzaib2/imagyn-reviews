// Trust & certification, rebuilt on Polaris web components.
//
// Nothing on this screen is a setting except the pause switch. Every pillar is calculated from
// the store's own data by trustCertification.server.ts and can never be set by hand, which the
// screen that shipped said in a paragraph and then undercut by looking exactly like the pages
// where things are editable.
//
// So the rebuild separates them: what the certification currently says, then the four
// requirements as a checklist with the one real action each, then — on its own, last — the one
// control the merchant has.
//
// The two intents are unchanged, including that they post `intent` rather than `_intent`. That
// difference is real and deliberate elsewhere in the app, so it is preserved rather than
// tidied; the Dashboard's own recheck posts the same way.
import { useEffect } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { showToast } from "../ui/toast";
import {
  OVERALL_STATUS_LABEL,
  OVERALL_STATUS_SUMMARY,
  OVERALL_STATUS_TONE,
  PILLAR_STATUS_LABEL,
  PILLAR_STATUS_TONE,
  MIN_VERIFIED_REVIEWS,
  REVIEW_PRACTICES_THRESHOLD,
  buildPillarViews,
} from "../../services/trustCertification.presentation";
import type { TrustCertificationSnapshot } from "../../services/trustCertification.server";
import styles from "../../styles/app.settings-form.next.module.css";

/** Exactly what app/routes/app.settings.trust.tsx's loader returns. */
export interface TrustScreenData {
  storeDomain: string | null;
  trust: TrustCertificationSnapshot;
}

type TrustActionData = { ok: boolean; error?: string; message?: string };

const formatTimestamp = (value: Date | string) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));

export function TrustScreen() {
  const { storeDomain, trust } = useLoaderData() as TrustScreenData;
  const fetcher = useFetcher<TrustActionData>();
  const busy = fetcher.state !== "idle";

  const pillars = buildPillarViews(trust, storeDomain);
  const error = fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;

  useEffect(() => {
    if (fetcher.data?.ok) showToast(fetcher.data.message || "Saved.");
  }, [fetcher.data]);

  // The one pillar with a genuinely gradual ratio. Same computation as the Dashboard's trust
  // card, deliberately: two different progress figures for one pillar would be worse than
  // none. Below the review minimum it counts reviews; above it, the published percentage.
  const practices = trust.pillars.reviewPractices;
  const practicesProgress =
    practices.verifiedReviewCount < MIN_VERIFIED_REVIEWS
      ? Math.round((practices.verifiedReviewCount / MIN_VERIFIED_REVIEWS) * 100)
      : Math.min(100, Math.round(((practices.percent ?? 0) / REVIEW_PRACTICES_THRESHOLD) * 100));

  const recheck = () => {
    const formData = new FormData();
    formData.set("intent", "recheck-trust");
    fetcher.submit(formData, { method: "post" });
  };

  const setPaused = (paused: boolean) => {
    const formData = new FormData();
    formData.set("intent", "toggle-pause");
    formData.set("paused", String(paused));
    fetcher.submit(formData, { method: "post" });
  };

  return (
    <s-page heading="Imagyn Certified" inlineSize="large">
      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Imagyn Certified is earned, never granted. Four requirements are checked from your own
          store data every day. While all four are met, shoppers can see the Imagyn Certified mark;
          if one stops being met, the mark comes off your storefront until it passes again.
        </s-paragraph>
      </div>

      {error ? (
        <s-section>
          <s-banner tone="critical" heading="That did not work">
            <s-paragraph>{error}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      {/* The lifecycle, stated where the merchant looks first: the deadline while at risk, and
          an honest note when the last daily check could not reach Shopify. */}
      {trust.status === "at_risk" && trust.graceEndsAt ? (
        <s-section>
          <s-banner tone="warning" heading={`Fix this by ${formatTimestamp(trust.graceEndsAt)} to keep the mark`}>
            <s-paragraph>
              A requirement below is no longer met. Shoppers still see the Imagyn Certified mark until then, and are
              told a requirement needs attention. If it is still not met, the mark comes off your storefront.
            </s-paragraph>
          </s-banner>
        </s-section>
      ) : null}
      {trust.recheckFailedAt ? (
        <s-section>
          <s-banner tone="info" heading="The last daily check couldn't reach Shopify">
            <s-paragraph>
              It was tried on {formatTimestamp(trust.recheckFailedAt)}. The result below is from the last successful
              check. If no check succeeds for three days, shoppers stop seeing the badge until one does.
            </s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      <s-section heading="Where you stand">
        <div className={styles.statusHero}>
          <div className={styles.statusHeroBody}>
            <s-badge tone={OVERALL_STATUS_TONE[trust.status]}>{OVERALL_STATUS_LABEL[trust.status]}</s-badge>
            <p className={styles.statusSummary}>{OVERALL_STATUS_SUMMARY[trust.status]}</p>
            <p className={styles.recordSub}>
              Last checked {formatTimestamp(trust.lastCheckedAt)}. Checked again automatically every day.
            </p>
          </div>
          <s-button variant="secondary" onClick={recheck} {...(busy ? { disabled: true } : {})}>
            {busy ? "Rechecking…" : "Recheck now"}
          </s-button>
        </div>

        <div className={styles.figures}>
          <div className={styles.figure} role="group" aria-label={`Published verified reviews: ${trust.verifiedReviewCount}`}>
            <span className={styles.figureValue}>{trust.verifiedReviewCount}</span>
            <span className={styles.figureLabel}>Published verified reviews</span>
          </div>
          <div
            className={styles.figure}
            role="group"
            aria-label={
              trust.verifiedReviewCount > 0
                ? `Average rating of verified reviews: ${trust.verifiedAverageRating.toFixed(1)}`
                : "Average rating of verified reviews: none yet"
            }
          >
            {/* An average of nothing is not zero. */}
            <span className={styles.figureValue}>
              {trust.verifiedReviewCount > 0 ? trust.verifiedAverageRating.toFixed(1) : "—"}
            </span>
            <span className={styles.figureLabel}>Average verified rating</span>
          </div>
        </div>
      </s-section>

      <s-section heading="The four requirements">
        <ul className={styles.pillarList}>
          {pillars.map((pillar) => (
            <li key={pillar.key} className={styles.pillarItem}>
              <div className={styles.pillarHead}>
                <span className={styles.pillarTitle}>{pillar.title}</span>
                <s-badge tone={PILLAR_STATUS_TONE[pillar.status]}>{PILLAR_STATUS_LABEL[pillar.status]}</s-badge>
              </div>

              <p className={styles.pillarDetail}>{pillar.detail}</p>

              {/* Only this pillar has a real ratio to show. Drawing a bar on the other three
                  would be inventing a gradient for something that is simply met or not. */}
              {pillar.key === "reviewPractices" ? (
                <div
                  className={styles.pillarTrack}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={practicesProgress}
                  aria-label="Progress toward transparent review practices"
                >
                  <div className={styles.pillarFill} style={{ width: `${practicesProgress}%` }} />
                </div>
              ) : null}

              {pillar.actionHref ? (
                <div className={styles.pillarActions}>
                  <s-button
                    variant="secondary"
                    href={pillar.actionHref}
                    {...(pillar.external ? { target: "_blank" } : {})}
                  >
                    {pillar.actionLabel}
                  </s-button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </s-section>

      {/* The only control on the page, so it is on its own and last. */}
      <s-section heading="What shoppers see">
        <s-switch
          label="Hide the trust badge and Imagyn Certified on my storefront"
          details="The requirements keep being checked while this is on. It only stops shoppers seeing the result."
          checked={trust.paused}
          {...(busy ? { disabled: true } : {})}
          onChange={(event) => setPaused((event.target as HTMLInputElement).checked)}
        />
      </s-section>
    </s-page>
  );
}
