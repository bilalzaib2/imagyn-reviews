// Review rewards, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. The reward is stated as what the customer receives, in one line, built from the same two
//     fields that will be posted. "Percentage off" plus "15" in two separate controls is the
//     configuration, not the outcome.
//  2. The three conditions are grouped under what they have in common — every one of them is
//     about a review's form, never its opinion — which turns the FTC note from a banner
//     explaining an absence into the heading of the section it governs. The note itself stays:
//     a merchant looking for a minimum-rating condition deserves the real reason it is not
//     there, not silence.
//  3. The activity counts carry the same four meanings but say what "Didn't qualify" is: a
//     normal outcome, not a failure. The legacy screen conveyed that only by withholding a
//     colour.
//
// WHAT DID NOT CHANGE
//
// One unnamed post — this action has no intent, it reads the six fields directly — with the
// same six field names, and the same server-side validation. Rewards are Free-tier by design;
// see rewards.server.ts.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { showToast } from "../ui/toast";
import type { RewardSettings } from "../../services/rewards.server";
import styles from "../../styles/app.settings-form.next.module.css";

/** Exactly what app/routes/app.settings.rewards.tsx's loader returns. */
export interface RewardsScreenData {
  settings: RewardSettings;
  stats: { issued: number; pending: number; failed: number; ineligible: number };
}

type RewardsActionData = { ok: boolean; error?: string };

export function RewardsScreen() {
  const { settings, stats } = useLoaderData() as RewardsScreenData;
  const fetcher = useFetcher<RewardsActionData>();
  const saving = fetcher.state !== "idle";

  const [enabled, setEnabled] = useState(settings.enabled);
  const [valueType, setValueType] = useState<RewardSettings["valueType"]>(settings.valueType);
  const [value, setValue] = useState(String(settings.value));
  const [requireVerified, setRequireVerified] = useState(settings.requireVerified);
  const [requirePhoto, setRequirePhoto] = useState(settings.requirePhoto);
  const [requireVideo, setRequireVideo] = useState(settings.requireVideo);

  const error = fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;

  useEffect(() => {
    if (fetcher.data?.ok) showToast("Review rewards saved.");
  }, [fetcher.data]);

  const dirty =
    enabled !== settings.enabled ||
    valueType !== settings.valueType ||
    value !== String(settings.value) ||
    requireVerified !== settings.requireVerified ||
    requirePhoto !== settings.requirePhoto ||
    requireVideo !== settings.requireVideo;

  const save = () => {
    const formData = new FormData();
    formData.set("enabled", String(enabled));
    formData.set("valueType", valueType);
    formData.set("value", value);
    formData.set("requireVerified", String(requireVerified));
    formData.set("requirePhoto", String(requirePhoto));
    formData.set("requireVideo", String(requireVideo));
    fetcher.submit(formData, { method: "post" });
  };

  const discard = () => {
    setEnabled(settings.enabled);
    setValueType(settings.valueType);
    setValue(String(settings.value));
    setRequireVerified(settings.requireVerified);
    setRequirePhoto(settings.requirePhoto);
    setRequireVideo(settings.requireVideo);
  };

  // Built from the two fields that will be posted, so it cannot describe a reward the server
  // would not create. The currency is deliberately not named: this screen's loader does not
  // know it, and guessing one would be worse than "off their next order".
  const conditions = [
    requireVerified ? "bought the product" : null,
    requirePhoto ? "added a photo" : null,
    requireVideo ? "added a video" : null,
  ].filter(Boolean) as string[];

  const rewardSentence =
    valueType === "percentage"
      ? `${value || "0"}% off their next order`
      : `${value || "0"} off their next order, in your store's currency`;

  return (
    <s-page heading="Review rewards" inlineSize="large">
      <ContextualSaveBar id="rewards-save-bar" open={dirty} saving={saving} onSave={save} onDiscard={discard} />

      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Thank a customer for a review with a real Shopify discount code, created and emailed
          automatically the moment their review is approved.
        </s-paragraph>
      </div>

      {error ? (
        <s-section>
          <s-banner tone="critical" heading="That could not be saved">
            <s-paragraph>{error}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      <s-section heading="The reward">
        <s-switch
          label="Reward customers for leaving a review"
          details={enabled ? undefined : "Turn this on to set the reward and who earns it."}
          checked={enabled}
          onChange={(event) => setEnabled((event.target as HTMLInputElement).checked)}
        />

        {enabled ? (
          <div className={styles.group}>
            <div className={styles.fieldGrid}>
              <s-select
                label="Discount type"
                value={valueType}
                onChange={(event) =>
                  setValueType((event.target as HTMLSelectElement).value as RewardSettings["valueType"])
                }
              >
                <s-option value="percentage">Percentage off</s-option>
                <s-option value="fixed_amount">Fixed amount off</s-option>
              </s-select>

              <s-number-field
                label={valueType === "percentage" ? "Percentage" : "Amount"}
                min={0}
                {...(valueType === "percentage" ? { max: 100 } : {})}
                value={value}
                onInput={(event) => setValue((event.target as HTMLInputElement).value)}
              />
            </div>

            {/* Not a restatement of the fields: this is the sentence the customer's experience
                amounts to, assembled from the same values the form posts. */}
            <p className={styles.note}>
              <strong className={styles.noteTitle}>What a customer gets</strong>
              {rewardSentence}
              {conditions.length > 0
                ? `, once their review is approved and they have ${conditions.join(" and ")}.`
                : ", once their review is approved."}
            </p>
          </div>
        ) : null}
      </s-section>

      {enabled ? (
        <>
          {/* The heading carries the rule the conditions all obey, which is what makes the note
              below it a reason rather than an apology. */}
          <s-section heading="Who earns it — judged on form, never on opinion">
            <s-checkbox
              label="They bought the product"
              details="Verified when this app can match the review to one of their orders."
              checked={requireVerified}
              onChange={(event) => setRequireVerified((event.target as HTMLInputElement).checked)}
            />
            <s-checkbox
              label="The review includes a photo"
              checked={requirePhoto}
              onChange={(event) => setRequirePhoto((event.target as HTMLInputElement).checked)}
            />
            <s-checkbox
              label="The review includes a video"
              checked={requireVideo}
              onChange={(event) => setRequireVideo((event.target as HTMLInputElement).checked)}
            />

            <s-banner tone="info" heading="There is no minimum-rating condition, on purpose">
              <s-paragraph>
                Every approved review meeting the conditions above earns the same reward, whatever
                its rating. Paying more for positive reviews is prohibited by the FTC&apos;s rules on
                consumer reviews and by Shopify&apos;s App Store requirements, so this app does not
                offer the option.
              </s-paragraph>
            </s-banner>
          </s-section>

          <s-section heading="How the code is created">
            <s-paragraph color="subdued">
              One code per review, the moment it is approved and meets every condition — never
              before, and never twice for the same review. The email that carries it is the
              &quot;Review reward&quot; template.
            </s-paragraph>
            <div className={styles.row}>
              <s-button variant="secondary" href="/app/email-studio?type=reward">
                Edit that email
              </s-button>
            </div>
          </s-section>
        </>
      ) : null}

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

      <s-section heading="What has happened so far">
        <div className={styles.figures}>
          <div className={styles.figure} role="group" aria-label={`Codes issued: ${stats.issued}`}>
            <span className={styles.figureValue}>{stats.issued}</span>
            <span className={styles.figureLabel}>Codes issued</span>
          </div>
          <div className={styles.figure} role="group" aria-label={`Waiting: ${stats.pending}`}>
            <span className={styles.figureValue}>{stats.pending}</span>
            <span className={styles.figureLabel}>Waiting</span>
          </div>
          <div
            className={`${styles.figure} ${stats.failed > 0 ? styles.figureCritical : ""}`}
            role="group"
            aria-label={`Failed: ${stats.failed}`}
          >
            <span className={styles.figureValue}>{stats.failed}</span>
            <span className={styles.figureLabel}>Failed</span>
          </div>
          {/* A review that did not meet the conditions is a normal outcome, so this figure gets
              no tone and the label says so rather than leaving it to be inferred. */}
          <div className={styles.figure} role="group" aria-label={`Did not meet the conditions: ${stats.ineligible}`}>
            <span className={styles.figureValue}>{stats.ineligible}</span>
            <span className={styles.figureLabel}>Didn&apos;t meet the conditions</span>
          </div>
        </div>
      </s-section>
    </s-page>
  );
}
