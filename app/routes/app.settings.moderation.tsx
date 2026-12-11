import { useEffect, useState } from "react";
import { useFetcher, useLoaderData, useRouteError } from "react-router";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { Checkbox, Frame, Select, TextField, Toast } from "@shopify/polaris";
import { Button } from "../components/ui/Button";
import { ContextualSaveBar } from "../components/ui/ContextualSaveBar";
import { Section } from "../components/ui/Section";
import { authenticateAdminDeduped } from "../services/auth-dedupe.server";
import {
  getOrCreateStore,
  updateModerationSettings,
  updateNewReviewNotificationSettings,
} from "../services/store.server";
import { getModerationSettings } from "../services/moderationRules.server";
import {
  parseWebReviewPolicy,
  WEB_REVIEW_POLICIES,
  WEB_REVIEW_POLICY_LABEL,
  type WebReviewPolicy,
} from "../services/reviewVerification.shared";
import { getNewReviewNotificationSettings } from "../services/reviewNotifications.server";
import { ModerationScreen } from "../components/settings/ModerationScreen";
import { useRedesignEnabled } from "../components/ui/useRedesignEnabled";
import styles from "../styles/app.management.module.css";

// Settings > Review Display > Publishing & Moderation. Split out of the former single
// app.settings.tsx (now the Settings workspace shell) — same loader/action logic, unchanged.
type LoaderData = {
  moderation: {
    enabled: boolean;
    minRating: number;
    requireVerified: boolean;
    holdLinks: boolean;
    holdProfanity: boolean;
    bannedWords: string;
    notifyOnHold: boolean;
    notifyEmail: string;
  };
  newReviewNotification: {
    enabled: boolean;
    email: string;
  };
  webReviews: { policy: WebReviewPolicy; emailConfirmation: boolean };
};

type ActionData = {
  ok: boolean;
  error?: string;
  message?: string;
};

export const loader = async ({ request }: LoaderFunctionArgs): Promise<LoaderData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);
  const [moderation, newReviewNotification] = await Promise.all([
    getModerationSettings(store.id),
    getNewReviewNotificationSettings(store.id),
  ]);

  return {
    moderation: {
      enabled: moderation.enabled,
      minRating: moderation.minRating,
      requireVerified: moderation.requireVerified,
      holdLinks: moderation.holdLinks,
      holdProfanity: moderation.holdProfanity,
      bannedWords: moderation.bannedWords.join("\n"),
      notifyOnHold: moderation.notifyOnHold,
      notifyEmail: moderation.notifyEmail ?? "",
    },
    newReviewNotification: {
      enabled: newReviewNotification.enabled,
      email: newReviewNotification.email ?? "",
    },
    webReviews: {
      policy: parseWebReviewPolicy(store.webReviewPolicy),
      emailConfirmation: store.webReviewEmailConfirmation,
    },
  };
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);

  const formData = await request.formData();
  const minRating = Number(formData.get("moderationMinRating") || "4");

  if (!Number.isInteger(minRating) || minRating < 1 || minRating > 5) {
    return { ok: false, error: "Minimum rating must be a whole number between 1 and 5." };
  }

  const notifyOnHold = formData.get("moderationNotifyOnHold") === "true";
  const notifyEmail = String(formData.get("moderationNotifyEmail") || "").trim();

  if (notifyOnHold && !EMAIL_PATTERN.test(notifyEmail)) {
    return { ok: false, error: "Enter a valid notification email address." };
  }

  const newReviewNotifyEnabled = formData.get("newReviewNotifyEnabled") === "true";
  const newReviewNotifyEmail = String(formData.get("newReviewNotifyEmail") || "").trim();

  if (newReviewNotifyEnabled && !EMAIL_PATTERN.test(newReviewNotifyEmail)) {
    return { ok: false, error: "Enter a valid email address for new-review notifications." };
  }

  try {
    await updateNewReviewNotificationSettings(store.id, {
      newReviewNotifyEnabled,
      newReviewNotifyEmail: newReviewNotifyEmail || null,
    });
    await updateModerationSettings(store.id, {
      moderationRulesEnabled: formData.get("moderationRulesEnabled") === "true",
      moderationMinRating: minRating,
      moderationRequireVerified: formData.get("moderationRequireVerified") === "true",
      moderationHoldLinks: formData.get("moderationHoldLinks") === "true",
      moderationHoldProfanity: formData.get("moderationHoldProfanity") === "true",
      moderationBannedWords: String(formData.get("moderationBannedWords") || ""),
      moderationNotifyOnHold: notifyOnHold,
      moderationNotifyEmail: notifyEmail || null,
      // Sent only by the screen that shows these controls; absent means "leave as is".
      ...(formData.has("webReviewPolicy")
        ? {
            webReviewPolicy: parseWebReviewPolicy(String(formData.get("webReviewPolicy"))),
            webReviewEmailConfirmation: formData.get("webReviewEmailConfirmation") === "true",
          }
        : {}),
    });
    return { ok: true, message: "Settings saved." };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unable to save settings." };
  }
};

const MIN_RATING_OPTIONS = [
  { label: "5 stars only", value: "5" },
  { label: "4 stars and up", value: "4" },
  { label: "3 stars and up", value: "3" },
  { label: "2 stars and up", value: "2" },
  { label: "1 star and up", value: "1" },
];

/** One route, two renderings, chosen per store by the redesign flag. */
export default function SettingsModerationPage() {
  const redesign = useRedesignEnabled();

  return redesign ? <ModerationScreen /> : <LegacySettingsModerationPage />;
}

function LegacySettingsModerationPage() {
  const { moderation, newReviewNotification, webReviews } = useLoaderData<typeof loader>();
  const moderationFetcher = useFetcher<ActionData>();
  const isSavingModeration = moderationFetcher.state !== "idle";

  const [toast, setToast] = useState<{ content: string; error?: boolean } | null>(null);
  const [moderationEnabled, setModerationEnabled] = useState(moderation.enabled);
  const [minRating, setMinRating] = useState(String(moderation.minRating));
  const [requireVerified, setRequireVerified] = useState(moderation.requireVerified);
  const [holdLinks, setHoldLinks] = useState(moderation.holdLinks);
  const [holdProfanity, setHoldProfanity] = useState(moderation.holdProfanity);
  const [bannedWords, setBannedWords] = useState(moderation.bannedWords);
  const [notifyOnHold, setNotifyOnHold] = useState(moderation.notifyOnHold);
  const [notifyEmail, setNotifyEmail] = useState(moderation.notifyEmail);
  const [newReviewNotifyEnabled, setNewReviewNotifyEnabled] = useState(newReviewNotification.enabled);
  const [newReviewNotifyEmail, setNewReviewNotifyEmail] = useState(newReviewNotification.email);
  const [webPolicy, setWebPolicy] = useState<string>(webReviews.policy);
  const [webConfirmation, setWebConfirmation] = useState(webReviews.emailConfirmation);

  useEffect(() => {
    if (!moderationFetcher.data) return;
    if (!moderationFetcher.data.ok) {
      setToast({ content: moderationFetcher.data.error || "Unable to save settings.", error: true });
      return;
    }
    setToast({ content: moderationFetcher.data.message || "Settings saved." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moderationFetcher.data]);

  const handleSaveModeration = () => {
    const formData = new FormData();
    formData.set("_intent", "save-moderation");
    formData.set("moderationRulesEnabled", String(moderationEnabled));
    formData.set("moderationMinRating", minRating);
    formData.set("moderationRequireVerified", String(requireVerified));
    formData.set("moderationHoldLinks", String(holdLinks));
    formData.set("moderationHoldProfanity", String(holdProfanity));
    formData.set("moderationBannedWords", bannedWords);
    formData.set("moderationNotifyOnHold", String(notifyOnHold));
    formData.set("moderationNotifyEmail", notifyEmail);
    formData.set("newReviewNotifyEnabled", String(newReviewNotifyEnabled));
    formData.set("newReviewNotifyEmail", newReviewNotifyEmail);
    formData.set("webReviewPolicy", webPolicy);
    formData.set("webReviewEmailConfirmation", String(webConfirmation));
    moderationFetcher.submit(formData, { method: "post" });
  };

  // Direct comparison against the loader's own real, persisted values — the same contract as
  // Email Studio's draft/initialContent pair. A successful save revalidates this route's loader
  // (fetcher submissions do so by default), at which point `moderation.*` matches what was just
  // submitted and this naturally reads false again — no separate "baseline" state to keep in sync.
  const hasUnsavedChanges =
    moderationEnabled !== moderation.enabled ||
    minRating !== String(moderation.minRating) ||
    requireVerified !== moderation.requireVerified ||
    holdLinks !== moderation.holdLinks ||
    holdProfanity !== moderation.holdProfanity ||
    bannedWords !== moderation.bannedWords ||
    notifyOnHold !== moderation.notifyOnHold ||
    notifyEmail !== moderation.notifyEmail ||
    newReviewNotifyEnabled !== newReviewNotification.enabled ||
    newReviewNotifyEmail !== newReviewNotification.email ||
    webPolicy !== webReviews.policy ||
    webConfirmation !== webReviews.emailConfirmation;

  const handleDiscardModeration = () => {
    setModerationEnabled(moderation.enabled);
    setMinRating(String(moderation.minRating));
    setRequireVerified(moderation.requireVerified);
    setHoldLinks(moderation.holdLinks);
    setHoldProfanity(moderation.holdProfanity);
    setBannedWords(moderation.bannedWords);
    setNotifyOnHold(moderation.notifyOnHold);
    setNotifyEmail(moderation.notifyEmail);
    setNewReviewNotifyEnabled(newReviewNotification.enabled);
    setNewReviewNotifyEmail(newReviewNotification.email);
    setWebPolicy(webReviews.policy);
    setWebConfirmation(webReviews.emailConfirmation);
  };

  return (
    <>
      <ContextualSaveBar
        id="moderation-save-bar"
        open={hasUnsavedChanges}
        saving={isSavingModeration}
        onSave={handleSaveModeration}
        onDiscard={handleDiscardModeration}
      />
      <Section
        title="Storefront reviews"
        description="Who can write a review on your storefront, and how a storefront review earns the Verified Buyer mark."
      >
        <Select
          label="Who can write a review on your storefront"
          options={WEB_REVIEW_POLICIES.map((policy) => ({ label: WEB_REVIEW_POLICY_LABEL[policy], value: policy }))}
          value={webPolicy}
          onChange={setWebPolicy}
          helpText={
            webPolicy === "off"
              ? "The write-a-review form is hidden. Customers review from the link in their review request."
              : webPolicy === "confirmed_buyers"
                ? "An email is required, and the review waits unpublished until the customer confirms it and it matches one of their orders from the last 60 days."
                : "Storefront reviews show the Verified Buyer mark only after the email is confirmed and matches an order."
          }
        />
        {webPolicy === "everyone" ? (
          <Checkbox
            label="Email reviewers a link to confirm their review"
            helpText="A confirmed email that matches an order from the last 60 days earns the Verified Buyer mark."
            checked={webConfirmation}
            onChange={setWebConfirmation}
          />
        ) : null}
      </Section>

      <Section
        title="Moderation Rules"
        description="Automatically publish trustworthy reviews and hold the rest for your review — reducing manual moderation without a complex rules builder."
      >
        <Checkbox
          label="Enable Moderation Rules"
          checked={moderationEnabled}
          onChange={setModerationEnabled}
          helpText={moderationEnabled ? undefined : "Turn this on to configure auto-publish, hold rules, and notifications."}
        />

        {moderationEnabled ? (
          <>
            <p className={styles.settingsGroupLabel}>Auto-publish</p>
            <Select label="Auto-publish reviews rated" options={MIN_RATING_OPTIONS} value={minRating} onChange={setMinRating} />
            <Checkbox label="Only auto-publish verified buyers" checked={requireVerified} onChange={setRequireVerified} />

            <p className={styles.settingsGroupLabel}>Always hold when a review</p>
            <Checkbox label="Contains a link" checked={holdLinks} onChange={setHoldLinks} />
            <Checkbox label="Contains profanity" checked={holdProfanity} onChange={setHoldProfanity} />
            <TextField
              label="Contains a banned word or phrase"
              value={bannedWords}
              onChange={setBannedWords}
              multiline={3}
              autoComplete="off"
              placeholder={"One word or phrase per line"}
              helpText="A review containing any of these is always held, regardless of rating."
            />

            <p className={styles.settingsGroupLabel}>Notify me</p>
            <Checkbox label="Email me when a review is held" checked={notifyOnHold} onChange={setNotifyOnHold} />
            {notifyOnHold ? (
              <TextField
                label="Notification email"
                type="email"
                autoComplete="off"
                placeholder="you@example.com"
                value={notifyEmail}
                onChange={setNotifyEmail}
              />
            ) : null}
          </>
        ) : null}

        <Button type="button" variant="primary" onClick={handleSaveModeration} disabled={isSavingModeration}>
          {isSavingModeration ? "Saving…" : "Save"}
        </Button>
      </Section>

      {/* Deliberately its own Section, outside the Moderation Rules toggle above: a new-review
          notification is useful whether or not a store runs Moderation Rules, so hiding it
          behind that switch would make it unreachable for the stores most likely to want it.
          Shares this page's single save/discard flow (same fetcher, same ContextualSaveBar) —
          one screen, one Save, rather than two competing save bars. */}
      <Section
        title="New review and question notifications"
        description="Get an email the moment a customer leaves a review or asks a question, with a link to read it and reply."
      >
        <Checkbox
          label="Email me when a customer submits a new review or question"
          checked={newReviewNotifyEnabled}
          onChange={setNewReviewNotifyEnabled}
          helpText="Sent for every review a customer submits — from your storefront or from a review request email — and every question asked on your product pages. Imported reviews and reviews you add yourself never trigger it."
        />
        {newReviewNotifyEnabled ? (
          <TextField
            label="Notification email"
            type="email"
            autoComplete="off"
            placeholder="you@example.com"
            value={newReviewNotifyEmail}
            onChange={setNewReviewNotifyEmail}
          />
        ) : null}

        <Button type="button" variant="primary" onClick={handleSaveModeration} disabled={isSavingModeration}>
          {isSavingModeration ? "Saving…" : "Save"}
        </Button>
      </Section>

      <div className={styles.toastFrame}>
        <Frame>
          {toast ? <Toast content={toast.content} error={toast.error} onDismiss={() => setToast(null)} /> : null}
        </Frame>
      </div>
    </>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}
