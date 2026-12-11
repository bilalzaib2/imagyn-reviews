// Publishing and moderation, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. The screen never said what happens when the rules are off. evaluateReview returns
//     autoApprove: false for a store with moderationRulesEnabled false — every review waits
//     for manual approval. That is the most consequential fact on the page and it was absent,
//     so the switch read like an optional extra rather than a choice between two policies.
//  2. Two Save buttons, in two sections, both calling the same handler and saving both
//     sections. One screen, one save.
//  3. A failed save was a toast and nothing else. A validation failure now stays on screen
//     next to the field it is about, because a toast about an email address disappears before
//     the merchant has finished reading the field.
//
// WHAT DID NOT CHANGE
//
// One post, `save-moderation`, carrying the same ten field names. Both sections still save
// together through one fetcher, for the reason the legacy screen gives: a new-review
// notification is useful whether or not a store runs moderation rules, so it is not nested
// under that switch, but two competing save bars on one screen is worse than one.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { showToast } from "../ui/toast";
import {
  WEB_REVIEW_POLICIES,
  WEB_REVIEW_POLICY_LABEL,
  type WebReviewPolicy,
} from "../../services/reviewVerification.shared";
import styles from "../../styles/app.settings-form.next.module.css";

/** Exactly what app/routes/app.settings.moderation.tsx's loader returns. */
export interface ModerationScreenData {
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
  newReviewNotification: { enabled: boolean; email: string };
  /** Optional so an older fixture without it reads as the default policy. */
  webReviews?: { policy: WebReviewPolicy; emailConfirmation: boolean };
}

type ModerationActionData = { ok: boolean; error?: string; message?: string };

const MIN_RATING_OPTIONS = [
  { label: "5 stars only", value: "5" },
  { label: "4 stars and up", value: "4" },
  { label: "3 stars and up", value: "3" },
  { label: "2 stars and up", value: "2" },
  { label: "1 star and up", value: "1" },
];

export function ModerationScreen() {
  const { moderation, newReviewNotification, webReviews = { policy: "everyone", emailConfirmation: false } } =
    useLoaderData() as ModerationScreenData;
  const fetcher = useFetcher<ModerationActionData>();
  const saving = fetcher.state !== "idle";

  const [enabled, setEnabled] = useState(moderation.enabled);
  const [minRating, setMinRating] = useState(String(moderation.minRating));
  const [requireVerified, setRequireVerified] = useState(moderation.requireVerified);
  const [holdLinks, setHoldLinks] = useState(moderation.holdLinks);
  const [holdProfanity, setHoldProfanity] = useState(moderation.holdProfanity);
  const [bannedWords, setBannedWords] = useState(moderation.bannedWords);
  const [notifyOnHold, setNotifyOnHold] = useState(moderation.notifyOnHold);
  const [notifyEmail, setNotifyEmail] = useState(moderation.notifyEmail);
  const [notifyNewReview, setNotifyNewReview] = useState(newReviewNotification.enabled);
  const [newReviewEmail, setNewReviewEmail] = useState(newReviewNotification.email);
  const [webPolicy, setWebPolicy] = useState<WebReviewPolicy>(webReviews.policy);
  const [webConfirmation, setWebConfirmation] = useState(webReviews.emailConfirmation);

  const error = fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;

  useEffect(() => {
    if (fetcher.data?.ok) showToast(fetcher.data.message || "Settings saved.");
  }, [fetcher.data]);

  // Compared against the loader's own persisted values, not a separate baseline. A successful
  // save revalidates the loader, at which point these match again and the bar closes itself.
  const dirty =
    enabled !== moderation.enabled ||
    minRating !== String(moderation.minRating) ||
    requireVerified !== moderation.requireVerified ||
    holdLinks !== moderation.holdLinks ||
    holdProfanity !== moderation.holdProfanity ||
    bannedWords !== moderation.bannedWords ||
    notifyOnHold !== moderation.notifyOnHold ||
    notifyEmail !== moderation.notifyEmail ||
    notifyNewReview !== newReviewNotification.enabled ||
    newReviewEmail !== newReviewNotification.email ||
    webPolicy !== webReviews.policy ||
    webConfirmation !== webReviews.emailConfirmation;

  const save = () => {
    const formData = new FormData();
    formData.set("_intent", "save-moderation");
    formData.set("moderationRulesEnabled", String(enabled));
    formData.set("moderationMinRating", minRating);
    formData.set("moderationRequireVerified", String(requireVerified));
    formData.set("moderationHoldLinks", String(holdLinks));
    formData.set("moderationHoldProfanity", String(holdProfanity));
    formData.set("moderationBannedWords", bannedWords);
    formData.set("moderationNotifyOnHold", String(notifyOnHold));
    formData.set("moderationNotifyEmail", notifyEmail);
    formData.set("newReviewNotifyEnabled", String(notifyNewReview));
    formData.set("newReviewNotifyEmail", newReviewEmail);
    formData.set("webReviewPolicy", webPolicy);
    formData.set("webReviewEmailConfirmation", String(webConfirmation));
    fetcher.submit(formData, { method: "post" });
  };

  const discard = () => {
    setEnabled(moderation.enabled);
    setMinRating(String(moderation.minRating));
    setRequireVerified(moderation.requireVerified);
    setHoldLinks(moderation.holdLinks);
    setHoldProfanity(moderation.holdProfanity);
    setBannedWords(moderation.bannedWords);
    setNotifyOnHold(moderation.notifyOnHold);
    setNotifyEmail(moderation.notifyEmail);
    setNotifyNewReview(newReviewNotification.enabled);
    setNewReviewEmail(newReviewNotification.email);
    setWebPolicy(webReviews.policy);
    setWebConfirmation(webReviews.emailConfirmation);
  };

  return (
    <s-page heading="Publishing & moderation" inlineSize="large">
      <ContextualSaveBar
        id="moderation-save-bar"
        open={dirty}
        saving={saving}
        onSave={save}
        onDiscard={discard}
      />

      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Decide which reviews go live by themselves and which wait for you.
        </s-paragraph>
      </div>

      {error ? (
        <s-section>
          <s-banner tone="critical" heading="That could not be saved">
            <s-paragraph>{error}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      {/* Who may write a review from the storefront, and how one becomes Verified Buyer.
          Enforced by api.reviews.tsx; the storefront form follows it. */}
      <s-section heading="Storefront reviews">
        <s-select
          label="Who can write a review on your storefront"
          value={webPolicy}
          onChange={(event) => setWebPolicy((event.target as HTMLSelectElement).value as WebReviewPolicy)}
        >
          {WEB_REVIEW_POLICIES.map((policy) => (
            <s-option key={policy} value={policy}>
              {WEB_REVIEW_POLICY_LABEL[policy]}
            </s-option>
          ))}
        </s-select>
        <p className={styles.fieldNote}>
          {webPolicy === "off"
            ? "The write-a-review form is hidden. Customers review from the link in their review request."
            : webPolicy === "confirmed_buyers"
              ? "An email is required. The review waits unpublished until the customer confirms it from their inbox and it matches one of their orders from the last 60 days; your rules above then decide whether it goes live."
              : "Storefront reviews are published by your rules above. They show the Verified Buyer mark only after the email is confirmed and matches an order."}
        </p>

        {webPolicy === "everyone" ? (
          <div className={styles.group}>
            <s-checkbox
              label="Email reviewers a link to confirm their review"
              details="Sent when a reviewer leaves an email. A confirmed email that matches an order from the last 60 days earns the Verified Buyer mark. Customers who unsubscribed are never emailed."
              checked={webConfirmation}
              onChange={(event) => setWebConfirmation((event.target as HTMLInputElement).checked)}
            />
          </div>
        ) : null}
      </s-section>

      <s-section heading="Automatic publishing">
        <s-switch
          label="Publish some reviews automatically"
          details={
            enabled
              ? "Reviews that pass the rules below go live as soon as they arrive."
              : // The consequential fact the legacy screen never stated: evaluateReview
                // returns autoApprove: false when this is off, so nothing publishes itself.
                "Every new review waits in your moderation queue until you approve it."
          }
          checked={enabled}
          onChange={(event) => setEnabled((event.target as HTMLInputElement).checked)}
        />

        {enabled ? (
          <div className={styles.group}>
            <s-select
              label="Publish automatically when a review is rated"
              value={minRating}
              onChange={(event) => setMinRating((event.target as HTMLSelectElement).value)}
            >
              {MIN_RATING_OPTIONS.map((option) => (
                <s-option key={option.value} value={option.value}>
                  {option.label}
                </s-option>
              ))}
            </s-select>

            <s-checkbox
              label="Only from verified buyers"
              details="A verified buyer is someone whose order this app can match to the review."
              checked={requireVerified}
              onChange={(event) => setRequireVerified((event.target as HTMLInputElement).checked)}
            />
          </div>
        ) : null}
      </s-section>

      {enabled ? (
        <>
          <s-section heading="Always hold a review that…">
            <s-paragraph color="subdued">
              These win over the rule above. A five-star review from a verified buyer is still
              held if it trips one of them.
            </s-paragraph>

            <div className={styles.group}>
              <s-checkbox
                label="Contains a link"
                checked={holdLinks}
                onChange={(event) => setHoldLinks((event.target as HTMLInputElement).checked)}
              />
              <s-checkbox
                label="Contains profanity"
                checked={holdProfanity}
                onChange={(event) => setHoldProfanity((event.target as HTMLInputElement).checked)}
              />
              {/* The placeholder is marked as an example. It used to be two bare words in list form,
                  which in the real admin read exactly like a configured list: on Verve Online, with
                  nothing saved, the field appeared to hold "refund" and "counterfeit". */}
              <s-text-area
                label="Contains one of these words or phrases"
                details="One per line. Matched whole-word, ignoring case."
                placeholder="For example: refund"
                rows={4}
                value={bannedWords}
                onInput={(event) => setBannedWords((event.target as HTMLTextAreaElement).value)}
              />
            </div>
          </s-section>

          <s-section heading="When a review is held">
            <s-checkbox
              label="Email me"
              checked={notifyOnHold}
              onChange={(event) => setNotifyOnHold((event.target as HTMLInputElement).checked)}
            />
            {notifyOnHold ? (
              <div className={styles.group}>
                <s-email-field
                  label="Send it to"
                  placeholder="you@example.com"
                  value={notifyEmail}
                  onInput={(event) => setNotifyEmail((event.target as HTMLInputElement).value)}
                />
              </div>
            ) : null}
          </s-section>
        </>
      ) : null}

      {/* Deliberately outside the switch above: this notification is useful whether or not a
          store runs moderation rules, so hiding it behind that switch would make it
          unreachable for the stores most likely to want it. */}
      <s-section heading="When a customer leaves a review or asks a question">
        <s-checkbox
          label="Email me every new review and question"
          details="Sent for reviews customers submit, from your storefront or a request email, and for questions asked on your product pages. Reviews you import or add yourself never trigger it."
          checked={notifyNewReview}
          onChange={(event) => setNotifyNewReview((event.target as HTMLInputElement).checked)}
        />
        {notifyNewReview ? (
          <div className={styles.group}>
            <s-email-field
              label="Send it to"
              placeholder="you@example.com"
              value={newReviewEmail}
              onInput={(event) => setNewReviewEmail((event.target as HTMLInputElement).value)}
            />
          </div>
        ) : null}
      </s-section>

      {/* Only while there is something to save, and not in a card of its own. A section holding
          nothing but a disabled Save read as an empty box in the real admin. The App Bridge
          save bar is the primary save; this row is its in-page twin. */}
      {dirty ? (
        <div className={styles.saveRow}>
          <s-button variant="primary" onClick={save} {...(saving || !dirty ? { disabled: true } : {})}>
            {saving ? "Saving…" : "Save"}
          </s-button>
          {dirty ? (
            <s-button variant="secondary" onClick={discard} {...(saving ? { disabled: true } : {})}>
              Discard
            </s-button>
          ) : null}
          <span className={styles.saveNote} role="status" aria-live="polite">
            {dirty ? "You have unsaved changes." : ""}
          </span>
        </div>
      ) : null}
    </s-page>
  );
}
