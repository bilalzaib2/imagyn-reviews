import { useLocation, useNavigation, useRevalidator } from "react-router";

import { WIDGET_ARTWORK } from "./artwork";
import { WIDGET_CARDS, inAppEditorHref, type WidgetCardDef } from "./widgetCatalog.shared";
import { themeEditorHref } from "../../services/themeEditorLink.shared";
import styles from "../../styles/app.widgets.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

type InstallState = "installed" | "not-installed" | "blocked" | "unknown";

interface InstallStatus {
  state: InstallState;
  checkedUrl?: string;
  reason?: string;
}

/** Exactly what app/routes/app.widgets.tsx's loader returns, in the parts this screen reads. */
export interface WidgetsScreenData {
  shop: string;
  error: string | null;
  canUseVideoReviewsCarousel: boolean;
  installStatus: Partial<Record<string, InstallStatus>>;
  /** The app's public client id, for the theme-editor deep links. */
  apiKey: string;
}

const STATE_LABEL: Record<InstallState, string> = {
  installed: "On your storefront",
  "not-installed": "Not added yet",
  blocked: "Can't check",
  unknown: "Not confirmed",
};

const STATE_TONE: Record<InstallState, "success" | "neutral" | "warning"> = {
  installed: "success",
  "not-installed": "neutral",
  blocked: "warning",
  unknown: "warning",
};

export function WidgetsScreen({ data }: { data: WidgetsScreenData }) {
  const { error, canUseVideoReviewsCarousel, installStatus, apiKey } = data;

  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();

  const isLoading = navigation.state === "loading" || revalidator.state === "loading";

  const installedCount = WIDGET_CARDS.filter(
    (card) => installStatus[card.key]?.state === "installed",
  ).length;

  return (
    <s-page heading="Widgets" inlineSize="large">
      {/* Page actions live in the content: s-page renders no action slots in the polaris-2.js
          build this app loads. See docs/REDESIGN_ROLLOUT.md. */}
      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Ten blocks you can place on your storefront. Each one reads your real reviews — nothing here is a
          mock-up of what it would look like.
        </s-paragraph>
        <div className={styles.pageActions}>
          <s-button variant="secondary" href={`/app/appearance${appContextSearch(location.search)}`}>
            Brand &amp; appearance
          </s-button>
        </div>
      </div>

      <p className={styles.loadingStatus} role="status" aria-live="polite">
        {isLoading ? "Checking your storefront…" : ""}
      </p>

      {error ? (
        <div className={styles.errorState} role="alert">
          <h2 className={styles.errorStateTitle}>Unable to load widgets</h2>
          <p className={styles.errorStateText}>{error}</p>
          <s-button variant="secondary" onClick={() => revalidator.revalidate()}>
            Try again
          </s-button>
        </div>
      ) : (
        <>
          <s-section>
            <p className={styles.summary}>
              {installedCount === 0
                ? "None detected on your storefront yet."
                : `${installedCount} of ${WIDGET_CARDS.length} detected on your storefront.`}
            </p>
          </s-section>

          <ul className={styles.grid}>
            {WIDGET_CARDS.map((card) => (
              <WidgetCard
                key={card.key}
                card={card}
                status={installStatus[card.key]}
                search={appContextSearch(location.search)}
                locked={Boolean(card.requiresPro) && !canUseVideoReviewsCarousel}
                apiKey={apiKey}
              />
            ))}
          </ul>
        </>
      )}
    </s-page>
  );
}

function WidgetCard({
  card,
  status,
  search,
  locked,
  apiKey,
}: {
  card: WidgetCardDef;
  apiKey: string;
  status?: InstallStatus;
  search: string;
  locked: boolean;
}) {
  const Artwork = card.blockHandle ? WIDGET_ARTWORK[card.blockHandle] : undefined;
  const state = status?.state;

  /**
   * The Review Carousel is the only block with its own customization screen in this dashboard.
   *
   * Keyed on the card, not on `status: "editable"` — that field marks Product Reviews as
   * editable, but Product Reviews has no in-app editor, so driving the button off it puts a
   * Customize action on a card whose only destination is the carousel's settings. Everything
   * else is configured in the Theme Editor and gets the install action alone, rather than a
   * button that would go somewhere unrelated.
   */
  const editorHref = inAppEditorHref(card.key, search);
  const hasInAppEditor = editorHref !== null;

  return (
    <li className={styles.card}>
      {/* Original artwork, not a screenshot and not a placeholder illustration. Decorative:
          the card's own heading and status carry the meaning, so it is hidden from the
          accessibility tree rather than given a redundant description. */}
      <div className={`${styles.artwork} ${styles[`stage_${card.previewContext ?? "neutral"}`] ?? ""}`} aria-hidden="true">
        {Artwork ? <Artwork /> : null}
      </div>

      <div className={styles.cardBody}>
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>{card.title}</h2>
          {card.requiresPro ? <s-badge tone="info">Pro</s-badge> : null}
        </div>

        <p className={styles.cardDescription}>{card.description}</p>

        {/* Install state is never asserted without evidence. `installDetectable: false` means
            the app has no marker for this block at all — which is a different thing from
            having looked and not found it, and saying "Not added yet" there would be a claim
            the app cannot support. */}
        <div className={styles.cardStatus}>
          {card.installDetectable === false ? (
            <span className={styles.statusNote}>This one can&apos;t be detected automatically.</span>
          ) : state ? (
            <>
              <s-badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</s-badge>
              {status?.reason ? <span className={styles.statusNote}>{status.reason}</span> : null}
            </>
          ) : (
            <span className={styles.statusNote}>Not checked yet.</span>
          )}
        </div>
      </div>

      <div className={styles.cardActions}>
        {locked ? (
          <s-button variant="secondary" href={`/app/billing${search}`}>
            Upgrade to use
          </s-button>
        ) : hasInAppEditor ? (
          <s-button variant="primary" href={editorHref ?? undefined}>
            Customize
          </s-button>
        ) : null}

        {card.blockHandle ? (
          <s-button
            variant={hasInAppEditor || locked ? "tertiary" : "secondary"}
            // App Bridge admin link, opened by the admin itself (themeEditorLink.shared.ts).
            href={themeEditorHref(card.blockHandle, apiKey) ?? "shopify://admin/themes"}
            target="_top"
          >
            Add to theme
          </s-button>
        ) : null}
      </div>
    </li>
  );
}
