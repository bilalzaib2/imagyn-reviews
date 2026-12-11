import { useLocation, useNavigation, useRevalidator } from "react-router";

import { WIDGET_ARTWORK } from "./artwork";
import { WIDGET_CARDS, inAppEditorHref, type WidgetCardDef } from "./widgetCatalog.shared";
import { themeEditorHref } from "../../services/themeEditorLink.shared";
import styles from "../../styles/app.widgets.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";
import { AppLink } from "../ui/AppLink";
import { useThemeBlockStatuses } from "../ui/useThemeBlockStatuses";
import type { ThemeBlockPlacement } from "../../services/themeExtensionStatus.shared";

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
  /** The store's Imagyn Certified status, shown on the Trust Badge card; null if never checked. */
  certificationStatus?: string | null;
  /** The app's public client id, for the theme-editor deep links. */
  apiKey: string;
}

// What the Trust Badge card says about the store itself. The card's artwork shows the
// certified seal, so the store's real status sits beside it: a store that is not certified
// must not read the artwork as a promise.
const CERTIFICATION_NOTE: Record<string, string> = {
  certified: "Your store is Imagyn Certified, so shoppers see the seal.",
  at_risk: "A certification requirement is failing, so shoppers see the rating without the seal.",
  not_certified: "Your store isn't certified yet, so shoppers see the rating without the seal.",
  pending: "Certification is still being checked, so shoppers see the rating without the seal.",
  needs_permission: "Certification needs a Shopify permission first, so shoppers see the rating without the seal.",
  paused: "You've hidden the badge on your storefront.",
};

const STATE_LABEL: Record<InstallState, string> = {
  installed: "On your storefront",
  "not-installed": "Not added yet",
  blocked: "Can't check",
  unknown: "Not confirmed",
};

// Shopify's own per-block answer (useThemeBlockStatuses).
const THEME_LABEL: Record<ThemeBlockPlacement["status"], string> = {
  active: "On your live theme",
  available: "Not added yet",
  unavailable: "Disabled in your theme",
  unknown: "Not confirmed",
};

const THEME_TONE: Record<ThemeBlockPlacement["status"], "success" | "neutral" | "warning"> = {
  active: "success",
  available: "neutral",
  unavailable: "warning",
  unknown: "neutral",
};

const STATE_TONE: Record<InstallState, "success" | "neutral" | "warning"> = {
  installed: "success",
  "not-installed": "neutral",
  blocked: "warning",
  unknown: "warning",
};

export function WidgetsScreen({ data }: { data: WidgetsScreenData }) {
  const { error, canUseVideoReviewsCarousel, installStatus, apiKey, certificationStatus } = data;

  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();

  const isLoading = navigation.state === "loading" || revalidator.state === "loading";

  const installedCount = WIDGET_CARDS.filter(
    (card) => installStatus[card.key]?.state === "installed",
  ).length;
  // Shopify's own answer, per block, read while the merchant has the page open. It needs no
  // storefront access, so it works on a password-protected store and for the three blocks the
  // storefront check cannot see. Preferred over the storefront check whenever it answers.
  const themeStatuses = useThemeBlockStatuses();
  const blockedReason = themeStatuses
    ? null
    : (WIDGET_CARDS.map((card) => installStatus[card.key]).find((status) => status?.state === "blocked")?.reason ?? null);
  const shownCount = themeStatuses
    ? WIDGET_CARDS.filter((card) => card.blockHandle && themeStatuses[card.blockHandle]?.status === "active").length
    : installedCount;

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
            {blockedReason ? (
              // Said once for the page. It used to be repeated under seven cards.
              <s-banner tone="info" heading="Your storefront can't be checked right now">
                <s-paragraph>{blockedReason}</s-paragraph>
              </s-banner>
            ) : (
              <p className={styles.summary}>
                {shownCount === 0
                  ? themeStatuses
                    ? "None of the ten blocks is on your live theme yet."
                    : "None detected on your storefront yet."
                  : `${shownCount} of ${WIDGET_CARDS.length} ${themeStatuses ? "on your live theme" : "detected on your storefront"}.`}
              </p>
            )}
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
                pageExplainsBlocked={Boolean(blockedReason)}
                themeStatus={card.blockHandle && themeStatuses ? (themeStatuses[card.blockHandle] ?? null) : null}
                certificationNote={
                  card.key === "trust-badge"
                    ? certificationStatus
                      ? (CERTIFICATION_NOTE[certificationStatus] ?? null)
                      : "Certification hasn't been checked yet, so shoppers see the rating without the seal."
                    : null
                }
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
  pageExplainsBlocked,
  certificationNote,
  themeStatus,
}: {
  card: WidgetCardDef;
  apiKey: string;
  status?: InstallStatus;
  search: string;
  locked: boolean;
  pageExplainsBlocked: boolean;
  certificationNote: string | null;
  themeStatus: ThemeBlockPlacement | null;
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

        {certificationNote ? (
          <p className={styles.statusNote}>
            {certificationNote}{" "}
            <AppLink to="/app/settings/trust" className={styles.inlineLink}>
              See the requirements
            </AppLink>
          </p>
        ) : null}

        {/* Install state is never asserted without evidence. `installDetectable: false` means
            the app has no marker for this block at all — which is a different thing from
            having looked and not found it, and saying "Not added yet" there would be a claim
            the app cannot support. */}
        <div className={styles.cardStatus}>
          {themeStatus ? (
            <>
              <s-badge tone={THEME_TONE[themeStatus.status]}>{THEME_LABEL[themeStatus.status]}</s-badge>
              {themeStatus.status === "active" && themeStatus.placements.length > 0 ? (
                <span className={styles.statusNote}>On: {themeStatus.placements.join(", ")}</span>
              ) : themeStatus.status !== "active" ? (
                <span className={styles.statusNote}>{card.placementHint}</span>
              ) : null}
            </>
          ) : card.installDetectable === false ? (
            <span className={styles.statusNote}>This one can&apos;t be detected automatically.</span>
          ) : state ? (
            <>
              <s-badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</s-badge>
              {status?.reason && !(state === "blocked" && pageExplainsBlocked) ? (
                <span className={styles.statusNote}>{status.reason}</span>
              ) : null}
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
