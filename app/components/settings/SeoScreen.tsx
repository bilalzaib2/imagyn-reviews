// Google, SEO & AI, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. The Google Shopping feed and "Other distribution channels" were two cards governed by
//     one switch, and the second card's only content was "turn on the review feed above".
//     They are one section with one switch and both URLs, because they are one feature.
//  2. A grid of cards in two widths, each with a coloured icon chip, for what is really five
//     groups of settings. Sections, in the order a merchant would ask the questions: what
//     search engines see, what Google Shopping gets, what is public, and what the AI does.
//  3. The AI section carried its structure in inline styles and nested paragraphs headed
//     "Display on" twice — once for per-product summaries and once for the store-wide one,
//     with the distinction between them explained in a footnote. They are now two subsections,
//     each naming what it controls.
//  4. The "Coming next" paragraph is gone. It was honest — it said plainly that nothing was
//     available — but a roadmap note is not a setting, and this is a settings screen. No
//     capability was removed with it.
//
// WHAT DID NOT CHANGE
//
// Four intents — toggleFeed, generateStoreSummary, updateAiSummaryDisplaySurfaces,
// togglePublicNetwork — posted as `intent`, with the same field names. Each AI display toggle
// still posts all four surfaces, because the action replaces the set rather than patching one.
// The Pro gate, the development-store exclusion and every honest caveat are kept verbatim in
// substance.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { showToast } from "../ui/toast";
import type { FeedReadiness } from "../../services/googleReviewFeed.server";
import type { StoreAiSummaryRecord } from "../../services/aiSummary.server";
import styles from "../../styles/app.settings-form.next.module.css";

/** Exactly what app/routes/app.settings.seo.tsx's loader returns. */
export interface SeoScreenData {
  canUseAI: boolean;
  feed: FeedReadiness;
  reviewSiteUrl: string;
  storeAiSummary: StoreAiSummaryRecord | null;
  aiSummaryOnProductReviewsEnabled: boolean;
  aiSummaryOnStoreReviewsEnabled: boolean;
  aiSummaryOnCarouselEnabled: boolean;
  aiSummaryOnReviewSiteEnabled: boolean;
  publicNetworkEnabled: boolean;
  isDevelopmentStore: boolean;
}

type SeoActionData = {
  ok: boolean;
  error?: string;
  feedUrl?: string | null;
  distributionFeedUrl?: string | null;
  storeAiSummary?: StoreAiSummaryRecord;
  publicNetworkEnabled?: boolean;
};

const formatGeneratedAt = (value: Date | string) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(value),
  );

export function SeoScreen() {
  const data = useLoaderData() as SeoScreenData;
  const {
    canUseAI,
    feed,
    reviewSiteUrl,
    storeAiSummary: loadedSummary,
    publicNetworkEnabled: loadedNetwork,
    isDevelopmentStore,
  } = data;

  const feedFetcher = useFetcher<SeoActionData>();
  const summaryFetcher = useFetcher<SeoActionData>();
  const surfaceFetcher = useFetcher<SeoActionData>();
  const networkFetcher = useFetcher<SeoActionData>();

  const [feedEnabled, setFeedEnabled] = useState(feed.feedEnabled);
  const [networkEnabled, setNetworkEnabled] = useState(loadedNetwork);
  const [surfaces, setSurfaces] = useState({
    productReviews: data.aiSummaryOnProductReviewsEnabled,
    storeReviews: data.aiSummaryOnStoreReviewsEnabled,
    carousel: data.aiSummaryOnCarouselEnabled,
    reviewSite: data.aiSummaryOnReviewSiteEnabled,
  });

  const feedUrl = feedFetcher.data?.ok ? feedFetcher.data.feedUrl : feed.feedUrl;
  const distributionFeedUrl = feedFetcher.data?.ok ? feedFetcher.data.distributionFeedUrl : feed.distributionFeedUrl;
  const storeSummary = summaryFetcher.data?.ok ? (summaryFetcher.data.storeAiSummary ?? loadedSummary) : loadedSummary;
  const generating = summaryFetcher.state !== "idle";
  const surfacesBusy = surfaceFetcher.state !== "idle";

  const totalFeedReviews = feed.eligibleReviewCount + feed.excludedReviewCount;
  const eligibleShare = totalFeedReviews > 0 ? Math.round((feed.eligibleReviewCount / totalFeedReviews) * 100) : null;

  // Each of these four reverts its own optimistic switch when the server says no. The legacy
  // screen did the same, and it matters: a switch that stays on after a failed save is a lie
  // about a stored setting.
  useEffect(() => {
    if (!feedFetcher.data) return;

    if (feedFetcher.data.ok) {
      showToast(feedEnabled ? "Review feed turned on." : "Review feed turned off.");
    } else {
      showToast(feedFetcher.data.error || "Unable to update the feed.", { isError: true });
      setFeedEnabled(feed.feedEnabled);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedFetcher.data]);

  useEffect(() => {
    if (!networkFetcher.data) return;

    if (networkFetcher.data.ok) {
      showToast(
        networkFetcher.data.publicNetworkEnabled
          ? "Your store now appears on the public network."
          : "Your store has been removed from the public network.",
      );
    } else {
      showToast(networkFetcher.data.error || "Unable to update that.", { isError: true });
      setNetworkEnabled(loadedNetwork);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networkFetcher.data]);

  useEffect(() => {
    if (!surfaceFetcher.data) return;

    if (surfaceFetcher.data.ok) {
      showToast("Saved.");
    } else {
      showToast(surfaceFetcher.data.error || "Unable to save that.", { isError: true });
      setSurfaces({
        productReviews: data.aiSummaryOnProductReviewsEnabled,
        storeReviews: data.aiSummaryOnStoreReviewsEnabled,
        carousel: data.aiSummaryOnCarouselEnabled,
        reviewSite: data.aiSummaryOnReviewSiteEnabled,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceFetcher.data]);

  useEffect(() => {
    if (!summaryFetcher.data) return;

    if (summaryFetcher.data.ok) showToast("Store summary generated.");
    else showToast(summaryFetcher.data.error || "Unable to generate that.", { isError: true });
  }, [summaryFetcher.data]);

  const toggleFeed = (next: boolean) => {
    setFeedEnabled(next);
    const formData = new FormData();
    formData.set("intent", "toggleFeed");
    formData.set("enabled", String(next));
    feedFetcher.submit(formData, { method: "post" });
  };

  const toggleNetwork = (next: boolean) => {
    setNetworkEnabled(next);
    const formData = new FormData();
    formData.set("intent", "togglePublicNetwork");
    formData.set("enabled", String(next));
    networkFetcher.submit(formData, { method: "post" });
  };

  const generateSummary = () => {
    const formData = new FormData();
    formData.set("intent", "generateStoreSummary");
    summaryFetcher.submit(formData, { method: "post" });
  };

  /** All four surfaces go with every change: the action replaces the set, it does not patch one. */
  const toggleSurface = (surface: keyof typeof surfaces, next: boolean) => {
    const updated = { ...surfaces, [surface]: next };
    setSurfaces(updated);

    const formData = new FormData();
    formData.set("intent", "updateAiSummaryDisplaySurfaces");
    formData.set("aiSummaryOnProductReviewsEnabled", String(updated.productReviews));
    formData.set("aiSummaryOnStoreReviewsEnabled", String(updated.storeReviews));
    formData.set("aiSummaryOnCarouselEnabled", String(updated.carousel));
    formData.set("aiSummaryOnReviewSiteEnabled", String(updated.reviewSite));
    surfaceFetcher.submit(formData, { method: "post" });
  };

  return (
    <s-page heading="Google, SEO & AI" inlineSize="large">
      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Where your approved reviews go beyond your own storefront: search results, Google
          Shopping, a public page, and what the AI makes of them.
        </s-paragraph>
      </div>

      {/* --------------------------------------------------- Structured data */}
      <s-section heading="What search engines see">
        <div className={styles.statusHero}>
          <div className={styles.statusHeroBody}>
            <s-badge tone="success">Already on</s-badge>
            <p className={styles.statusSummary}>
              Every product page publishes your star rating and approved reviews as structured
              data, in the form search engines read. There is nothing to set up.
            </p>
          </div>
        </div>
        <p className={styles.note}>
          To stop it on a particular theme, turn off &quot;Include reviews in search engine
          markup&quot; on the Product Reviews Widget block in Shopify&apos;s theme editor.
        </p>
      </s-section>

      {/* --------------------------------------------------- Feeds. One switch, so one section. */}
      <s-section heading="Feeds for Google Shopping and anywhere else">
        <s-paragraph color="subdued">
          A live feed of your approved reviews, in the format Google Merchant Center accepts, plus
          the same reviews as plain JSON for any other network or script. One switch covers both.
        </s-paragraph>

        <s-switch
          label="Publish a review feed"
          checked={feedEnabled}
          {...(feedFetcher.state !== "idle" ? { disabled: true } : {})}
          onChange={(event) => toggleFeed((event.target as HTMLInputElement).checked)}
        />

        {!feed.hasStoreDomain ? (
          <s-banner tone="warning" heading="No storefront domain on file">
            <s-paragraph>
              Until your store has a storefront domain, the feed cannot link to any product.
            </s-paragraph>
          </s-banner>
        ) : null}

        {feedEnabled ? (
          <div className={styles.group}>
            {totalFeedReviews > 0 ? (
              <div>
                <p className={styles.feedCount}>
                  {feed.eligibleReviewCount} of {totalFeedReviews} review
                  {totalFeedReviews === 1 ? "" : "s"} are in the feed
                </p>
                <div
                  className={styles.pillarTrack}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={eligibleShare ?? 0}
                  aria-label="Share of reviews included in the feed"
                >
                  <div className={styles.pillarFill} style={{ width: `${eligibleShare ?? 0}%` }} />
                </div>
                {feed.excludedReviewCount > 0 ? (
                  // The reasons, not just the count: both are fixable, and which one it is
                  // decides what the merchant does next.
                  <p className={styles.groupNote}>
                    {feed.excludedReviewCount} left out — {feed.excludedReasons.noProductHandle} with no storefront
                    product to link to, {feed.excludedReasons.missingContent} with nothing written.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className={styles.groupNote}>Nothing is eligible for the feed yet.</p>
            )}

            {feedUrl ? (
              <div className={styles.urlRow}>
                <span className={styles.urlLabel}>Google Merchant Center feed</span>
                <code className={styles.urlValue}>{feedUrl}</code>
                <s-button variant="secondary" href={feedUrl} target="_blank">
                  Open it
                </s-button>
              </div>
            ) : null}

            {distributionFeedUrl ? (
              <div className={styles.urlRow}>
                <span className={styles.urlLabel}>Plain JSON, for anything else</span>
                <code className={styles.urlValue}>{distributionFeedUrl}</code>
                <s-button variant="secondary" href={distributionFeedUrl} target="_blank">
                  Open it
                </s-button>
              </div>
            ) : null}

            <p className={styles.note}>
              <strong className={styles.noteTitle}>What to do with the first one</strong>
              Add it in Google Merchant Center under Products → Feeds as a scheduled fetch. That
              needs a Merchant Center account, which you set up with Google directly — this app
              does not create or manage one for you.
            </p>
          </div>
        ) : null}
      </s-section>

      {/* --------------------------------------------------- Public surfaces */}
      <s-section heading="Pages anyone can see">
        <div className={styles.urlRow}>
          <span className={styles.urlLabel}>Your public review page</span>
          <code className={styles.urlValue}>{reviewSiteUrl}</code>
          <s-button variant="secondary" href={reviewSiteUrl} target="_blank">
            View it
          </s-button>
        </div>
        <p className={styles.groupNote}>
          The same approved reviews your storefront shows, on a page you can link to from an email
          signature, a bio or an ad. Always available.
        </p>

        <div className={styles.divider} />

        <s-switch
          label="List my store on the public Imagyn Reviews network"
          checked={networkEnabled}
          {...(networkFetcher.state !== "idle" ? { disabled: true } : {})}
          onChange={(event) => toggleNetwork((event.target as HTMLInputElement).checked)}
        />
        {/* No traffic, sales or ranking claim is attached to this, because none has been
            measured. It says what the setting does and nothing else. */}
        <p className={styles.groupNote}>
          {networkEnabled
            ? "Only reviews you have already approved are included. Turning this off removes your store, products and reviews from the network — it never deletes a review or changes your storefront."
            : "Your store is not shown on the network. Your storefront widgets, review collection and public review page are unaffected either way."}
        </p>
        {isDevelopmentStore ? (
          <s-banner tone="info" heading="This is a development store">
            <s-paragraph>
              The setting is saved, but a development store is left out of the public network
              regardless of it.
            </s-paragraph>
          </s-banner>
        ) : null}
      </s-section>

      {/* --------------------------------------------------- AI */}
      <s-section heading="What the AI does with your reviews">
        {!canUseAI ? (
          <s-banner tone="info" heading="AI features need Pro">
            <s-paragraph>
              Summaries and reply drafts are a Pro feature. Everything above works on every plan.
            </s-paragraph>
            <div className={styles.bannerActions}>
              <s-button variant="secondary" href="/app/billing">
                See plans
              </s-button>
            </div>
          </s-banner>
        ) : (
          <s-paragraph color="subdued">
            Written from your own approved reviews, and from nothing else.
          </s-paragraph>
        )}

        <h3 className={styles.subheading}>A summary per product</h3>
        <p className={styles.groupNote}>
          What customers say about one product. Each product gets its own — never another
          product&apos;s, and never the store-wide one. Regenerate from the product&apos;s page.
        </p>
        <div className={styles.group}>
          <s-checkbox
            label="Show it in the Product Reviews widget"
            checked={surfaces.productReviews}
            {...(!canUseAI || surfacesBusy ? { disabled: true } : {})}
            onChange={(event) => toggleSurface("productReviews", (event.target as HTMLInputElement).checked)}
          />
          <p className={styles.groupNote}>
            The standalone Product AI Summary block has no switch here — add or remove it in
            Shopify&apos;s theme editor, like any other block.
          </p>
        </div>

        <div className={styles.divider} />

        <h3 className={styles.subheading}>One summary for the whole store</h3>
        <p className={styles.groupNote}>
          Written across every approved review you have, not one product&apos;s.
        </p>

        <div className={styles.group}>
          {storeSummary ? (
            <blockquote className={styles.quote}>
              {storeSummary.summary}
              <cite className={styles.quoteCite}>
                From {storeSummary.reviewCountUsed} approved review
                {storeSummary.reviewCountUsed === 1 ? "" : "s"} · generated{" "}
                {formatGeneratedAt(storeSummary.generatedAt)}
              </cite>
            </blockquote>
          ) : (
            <p className={styles.groupNote}>
              {canUseAI
                ? "Not written yet. It will use your approved reviews only."
                : "Available on Pro."}
            </p>
          )}

          <div className={styles.row}>
            <s-button
              variant="secondary"
              onClick={generateSummary}
              {...(!canUseAI || generating ? { disabled: true } : {})}
            >
              {generating ? "Writing…" : storeSummary ? "Write it again" : "Write it"}
            </s-button>
          </div>

          <h4 className={styles.subheading}>Show it on</h4>
          <s-checkbox
            label="The Reviews Summary widget"
            checked={surfaces.storeReviews}
            {...(!canUseAI || surfacesBusy ? { disabled: true } : {})}
            onChange={(event) => toggleSurface("storeReviews", (event.target as HTMLInputElement).checked)}
          />
          <s-checkbox
            label="The Review Carousel"
            details="On a product page the carousel shows that product's own summary instead — one switch covers both."
            checked={surfaces.carousel}
            {...(!canUseAI || surfacesBusy ? { disabled: true } : {})}
            onChange={(event) => toggleSurface("carousel", (event.target as HTMLInputElement).checked)}
          />
          <s-checkbox
            label="Your public review page"
            checked={surfaces.reviewSite}
            {...(!canUseAI || surfacesBusy ? { disabled: true } : {})}
            onChange={(event) => toggleSurface("reviewSite", (event.target as HTMLInputElement).checked)}
          />
          <p className={styles.groupNote}>
            The standalone Store AI Summary block has no switch here either — it is controlled in
            the theme editor.
          </p>
        </div>

        <div className={styles.divider} />

        <h3 className={styles.subheading}>Draft replies</h3>
        <p className={styles.groupNote}>
          A starting reply to a customer review, written from what they actually said. You read and
          edit it before it sends. It is offered on each review, in the review&apos;s own panel.
        </p>
      </s-section>
    </s-page>
  );
}
