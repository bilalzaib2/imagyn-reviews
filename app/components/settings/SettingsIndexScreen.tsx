import { useMemo, useState } from "react";
import { Link as RouterLink, useLocation } from "react-router";

import {
  SETTINGS_ENTRIES,
  SETTINGS_GROUPS,
  matchesSettingsQuery,
  type SettingsEntry,
} from "./settingsCatalog.shared";
import styles from "../../styles/app.settings.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

/** Exactly what app/routes/app.settings._index.tsx's loader returns. */
export interface SettingsIndexScreenData {
  planName: string;
  autoRequestEnabled: boolean;
  reminderEmailsEnabled: boolean;
  reminder1DelayDays: number;
  reminderFinalDelayDays: number;
  canUseAutomaticReviewRequests: boolean;
  canUseEmailReminders: boolean;
  canUseCustomBranding: boolean;
}

export function SettingsIndexScreen({ data }: { data: SettingsIndexScreenData }) {
  const {
    planName,
    autoRequestEnabled,
    reminderEmailsEnabled,
    reminder1DelayDays,
    reminderFinalDelayDays,
    canUseAutomaticReviewRequests,
    canUseEmailReminders,
    canUseCustomBranding,
  } = data;

  const location = useLocation();
  const [query, setQuery] = useState("");

  /**
   * A live status line, only where the loader actually knows one.
   *
   * Every other row gets no status rather than an invented one. A settings index that labels
   * each row "Configured" because it has no better answer is worse than one that says nothing.
   */
  const status: Partial<Record<string, { text: string; tone: "success" | "neutral" | "info" }>> = {
    requests: canUseAutomaticReviewRequests
      ? autoRequestEnabled
        ? {
            text: reminderEmailsEnabled
              ? `On · reminders at ${reminder1DelayDays} and ${reminderFinalDelayDays} days`
              : "On · no reminders",
            tone: "success",
          }
        : { text: "Off", tone: "neutral" }
      : { text: "Pro feature", tone: "info" },
    "email-studio": canUseEmailReminders
      ? undefined
      : { text: "Reminders need Pro", tone: "info" },
    appearance: canUseCustomBranding ? undefined : { text: "Branding removal needs Pro", tone: "info" },
    billing: { text: planName, tone: "neutral" },
  };

  const groups = useMemo(
    () =>
      SETTINGS_GROUPS.map((group) => ({
        ...group,
        entries: SETTINGS_ENTRIES.filter(
          (entry) => entry.group === group.key && matchesSettingsQuery(entry, query),
        ),
      })).filter((group) => group.entries.length > 0),
    [query],
  );

  const matchCount = groups.reduce((sum, group) => sum + group.entries.length, 0);
  const searching = query.trim().length > 0;

  return (
    <s-page heading="Settings" inlineSize="large">
      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Everything you can configure, in one place. {SETTINGS_ENTRIES.length} settings across{" "}
          {SETTINGS_GROUPS.length} areas.
        </s-paragraph>
      </div>

      <s-section>
        <div className={styles.searchField}>
          <s-search-field
            label="Search settings"
            placeholder="Search settings — try “reminder”, “discount” or “schema”"
            value={query}
            onInput={(event) => setQuery((event.target as HTMLInputElement).value)}
          />
        </div>

        {/* Announced, because filtering a list by typing changes the page under a screen
            reader with nothing to hear otherwise. */}
        <p className={styles.resultCount} role="status" aria-live="polite">
          {searching
            ? matchCount === 0
              ? `Nothing matches “${query.trim()}”.`
              : `${matchCount} setting${matchCount === 1 ? "" : "s"} match “${query.trim()}”.`
            : ""}
        </p>
      </s-section>

      {matchCount === 0 ? (
        <s-section>
          <div className={styles.emptyState}>
            <h2 className={styles.emptyTitle}>No settings match that</h2>
            <p className={styles.emptyBody}>
              Try a shorter word, or clear the search to see all {SETTINGS_ENTRIES.length}.
            </p>
            <s-button variant="secondary" onClick={() => setQuery("")}>
              Clear search
            </s-button>
          </div>
        </s-section>
      ) : (
        groups.map((group) => (
          <s-section key={group.key}>
            <h2 className={styles.groupTitle}>{group.label}</h2>
            <p className={styles.groupDescription}>{group.description}</p>

            <ul className={styles.entryList}>
              {group.entries.map((entry) => (
                <SettingsRow
                  key={entry.key}
                  entry={entry}
                  search={appContextSearch(location.search)}
                  status={status[entry.key]}
                />
              ))}
            </ul>
          </s-section>
        ))
      )}
    </s-page>
  );
}

function SettingsRow({
  entry,
  search,
  status,
}: {
  entry: SettingsEntry;
  search: string;
  status?: { text: string; tone: "success" | "neutral" | "info" };
}) {
  return (
    <li className={styles.entryItem}>
      {/* The whole row is the link, so the target is the full width of the row rather than a
          small "Configure" button at the end of it. */}
      <RouterLink className={styles.entryLink} to={`${entry.href}${search}`}>
        <span className={styles.entryBody}>
          <span className={styles.entryTitle}>{entry.title}</span>
          <span className={styles.entryDescription}>{entry.description}</span>
        </span>
        {status ? (
          <span className={styles.entryStatus}>
            <s-badge tone={status.tone}>{status.text}</s-badge>
          </span>
        ) : null}
        <span className={styles.entryChevron} aria-hidden="true">
          ›
        </span>
      </RouterLink>
    </li>
  );
}
