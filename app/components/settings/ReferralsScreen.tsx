// Referrals, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. The program is two rewards that only make sense together, and the screen presented them
//     as four unrelated controls in a column. They are now one section with the sentence the
//     arrangement amounts to, built from the same values the form posts.
//  2. The codes list had no totals, so "is this working?" meant adding up cards by eye. Three
//     figures now answer it, counted from the records the loader already returned.
//  3. Each code's result message replaced the one before it in an unlabelled paragraph. The
//     result of checking a code now sits on that code's own row, announced.
//  4. The code itself was a <strong> inside a sentence. It is the thing the merchant has to
//     give someone, so it is set apart and selectable as a whole.
//
// WHAT DID NOT CHANGE
//
// Three intents — saveProgram, createReferral, checkConversions — posted as `intent`, with the
// same field names, and the same server-side validation. Conversions are still detected from
// Shopify's own order data with no new webhook; see referrals.server.ts.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { showToast } from "../ui/toast";
import type { ReferralProgramSettings, ReferralRecord } from "../../services/referrals.server";
import styles from "../../styles/app.settings-form.next.module.css";

/** Exactly what app/routes/app.settings.referrals.tsx's loader returns. */
export interface ReferralsScreenData {
  program: ReferralProgramSettings;
  referrals: ReferralRecord[];
}

type ReferralsActionData = { ok: boolean; error?: string; message?: string };

/** "15% off" or "15 off" — the currency is not in this loader, so it is not named. */
function rewardPhrase(type: string, value: string) {
  return type === "percentage" ? `${value || "0"}% off` : `${value || "0"} off`;
}

export function ReferralsScreen() {
  const { program, referrals } = useLoaderData() as ReferralsScreenData;

  const programFetcher = useFetcher<ReferralsActionData>();
  const createFetcher = useFetcher<ReferralsActionData>();

  const [enabled, setEnabled] = useState(program.enabled);
  const [refereeValueType, setRefereeValueType] = useState(program.refereeValueType);
  const [refereeValue, setRefereeValue] = useState(String(program.refereeValue));
  const [referrerValueType, setReferrerValueType] = useState(program.referrerValueType);
  const [referrerValue, setReferrerValue] = useState(String(program.referrerValue));
  const [minimumOrderAmount, setMinimumOrderAmount] = useState(
    program.minimumOrderAmount ? String(program.minimumOrderAmount) : "",
  );

  const [referrerEmail, setReferrerEmail] = useState("");
  const [referrerName, setReferrerName] = useState("");

  const saving = programFetcher.state !== "idle";
  const creating = createFetcher.state !== "idle";
  const saveError = programFetcher.data && !programFetcher.data.ok ? programFetcher.data.error : null;
  const createError = createFetcher.data && !createFetcher.data.ok ? createFetcher.data.error : null;

  useEffect(() => {
    if (programFetcher.data?.ok) showToast(programFetcher.data.message || "Referral program saved.");
  }, [programFetcher.data]);

  useEffect(() => {
    if (!createFetcher.data?.ok) return;
    showToast(createFetcher.data.message || "Code created.");
    setReferrerEmail("");
    setReferrerName("");
  }, [createFetcher.data]);

  // Only the persisted program counts as unsaved. The two fields that create a code are
  // ephemeral inputs for a separate action, not settings with a discard-to-previous contract.
  const dirty =
    enabled !== program.enabled ||
    refereeValueType !== program.refereeValueType ||
    refereeValue !== String(program.refereeValue) ||
    referrerValueType !== program.referrerValueType ||
    referrerValue !== String(program.referrerValue) ||
    minimumOrderAmount !== (program.minimumOrderAmount ? String(program.minimumOrderAmount) : "");

  const saveProgram = () => {
    const formData = new FormData();
    formData.set("intent", "saveProgram");
    formData.set("enabled", String(enabled));
    formData.set("referrerValueType", referrerValueType);
    formData.set("referrerValue", referrerValue);
    formData.set("refereeValueType", refereeValueType);
    formData.set("refereeValue", refereeValue);
    formData.set("minimumOrderAmount", minimumOrderAmount);
    programFetcher.submit(formData, { method: "post" });
  };

  const discard = () => {
    setEnabled(program.enabled);
    setRefereeValueType(program.refereeValueType);
    setRefereeValue(String(program.refereeValue));
    setReferrerValueType(program.referrerValueType);
    setReferrerValue(String(program.referrerValue));
    setMinimumOrderAmount(program.minimumOrderAmount ? String(program.minimumOrderAmount) : "");
  };

  const createReferral = () => {
    const formData = new FormData();
    formData.set("intent", "createReferral");
    formData.set("referrerEmail", referrerEmail);
    formData.set("referrerName", referrerName);
    createFetcher.submit(formData, { method: "post" });
  };

  // Counted from the records the loader already returned — nothing extra is fetched, and
  // nothing is estimated.
  const conversions = referrals.reduce((sum, referral) => sum + referral.conversionCount, 0);
  const rewarded = referrals.reduce((sum, referral) => sum + referral.rewardedCount, 0);

  return (
    <s-page heading="Referrals" inlineSize="large">
      <ContextualSaveBar
        id="referrals-save-bar"
        open={dirty}
        saving={saving}
        onSave={saveProgram}
        onDiscard={discard}
      />

      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          A customer shares a real Shopify discount code. When someone&apos;s order actually uses
          it, this app sees that in your order data and rewards the person who shared it.
        </s-paragraph>
      </div>

      {saveError ? (
        <s-section>
          <s-banner tone="critical" heading="That could not be saved">
            <s-paragraph>{saveError}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      <s-section heading="The two rewards">
        <s-switch
          label="Run a referral program"
          details={enabled ? undefined : "Turn this on to set the rewards and start creating codes."}
          checked={enabled}
          onChange={(event) => setEnabled((event.target as HTMLInputElement).checked)}
        />

        {enabled ? (
          <div className={styles.group}>
            <h3 className={styles.subheading}>What the new customer gets</h3>
            <div className={styles.fieldGrid}>
              <s-select
                label="Discount type"
                value={refereeValueType}
                onChange={(event) =>
                  setRefereeValueType(
                    (event.target as HTMLSelectElement).value as ReferralProgramSettings["refereeValueType"],
                  )
                }
              >
                <s-option value="percentage">Percentage off</s-option>
                <s-option value="fixed_amount">Fixed amount off</s-option>
              </s-select>
              <s-number-field
                label={refereeValueType === "percentage" ? "Percentage" : "Amount"}
                min={0}
                value={refereeValue}
                onInput={(event) => setRefereeValue((event.target as HTMLInputElement).value)}
              />
            </div>

            <h3 className={styles.subheading}>What the person who referred them gets</h3>
            <div className={styles.fieldGrid}>
              <s-select
                label="Discount type"
                value={referrerValueType}
                onChange={(event) =>
                  setReferrerValueType(
                    (event.target as HTMLSelectElement).value as ReferralProgramSettings["referrerValueType"],
                  )
                }
              >
                <s-option value="percentage">Percentage off</s-option>
                <s-option value="fixed_amount">Fixed amount off</s-option>
              </s-select>
              <s-number-field
                label={referrerValueType === "percentage" ? "Percentage" : "Amount"}
                min={0}
                value={referrerValue}
                onInput={(event) => setReferrerValue((event.target as HTMLInputElement).value)}
              />
            </div>

            <s-number-field
              label="Only count orders above this amount"
              details="Leave it blank to count every order."
              min={0}
              value={minimumOrderAmount}
              onInput={(event) => setMinimumOrderAmount((event.target as HTMLInputElement).value)}
            />

            {/* The arrangement in one sentence, from the same values the form posts. Four
                controls in a column do not say who pays what to whom. */}
            <p className={styles.note}>
              <strong className={styles.noteTitle}>How it works out</strong>
              The new customer gets {rewardPhrase(refereeValueType, refereeValue)} their first order.
              Once that order goes through
              {minimumOrderAmount ? ` and is over ${minimumOrderAmount}` : ""}, the customer who
              referred them gets {rewardPhrase(referrerValueType, referrerValue)} their next one.
            </p>
          </div>
        ) : null}

        <div className={styles.saveRow}>
          <s-button variant="primary" onClick={saveProgram} {...(saving || !dirty ? { disabled: true } : {})}>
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
      </s-section>

      {program.enabled ? (
        <s-section heading="Give a customer a code">
          <s-paragraph color="subdued">
            This creates a real Shopify discount code in that person&apos;s name, for them to share.
          </s-paragraph>

          <div className={styles.group}>
            <div className={styles.fieldGrid}>
              <s-email-field
                label="Their email"
                placeholder="customer@example.com"
                value={referrerEmail}
                onInput={(event) => setReferrerEmail((event.target as HTMLInputElement).value)}
                {...(createError ? { error: createError } : {})}
              />
              <s-text-field
                label="Their name"
                details="Optional."
                value={referrerName}
                onInput={(event) => setReferrerName((event.target as HTMLInputElement).value)}
              />
            </div>
            <div className={styles.row}>
              <s-button
                variant="secondary"
                onClick={createReferral}
                {...(creating || !referrerEmail ? { disabled: true } : {})}
              >
                {creating ? "Creating…" : "Create a code"}
              </s-button>
            </div>
          </div>
        </s-section>
      ) : null}

      <s-section heading="Codes you have given out">
        {referrals.length === 0 ? (
          <div className={styles.emptyState}>
            <h3 className={styles.emptyTitle}>No codes yet</h3>
            <p className={styles.emptyBody}>
              {program.enabled
                ? "Create one above for a customer who would recommend you."
                : "Turn the program on above, then create your first code."}
            </p>
          </div>
        ) : (
          <>
            <div className={styles.figures}>
              <div className={styles.figure} role="group" aria-label={`Codes given out: ${referrals.length}`}>
                <span className={styles.figureValue}>{referrals.length}</span>
                <span className={styles.figureLabel}>Codes given out</span>
              </div>
              <div className={styles.figure} role="group" aria-label={`Orders that used one: ${conversions}`}>
                <span className={styles.figureValue}>{conversions}</span>
                <span className={styles.figureLabel}>Orders that used one</span>
              </div>
              <div className={styles.figure} role="group" aria-label={`Referrers rewarded: ${rewarded}`}>
                <span className={styles.figureValue}>{rewarded}</span>
                <span className={styles.figureLabel}>Referrers rewarded</span>
              </div>
            </div>

            <ul className={styles.recordList}>
              {referrals.map((referral) => (
                <ReferralRow key={referral.id} referral={referral} />
              ))}
            </ul>
          </>
        )}
      </s-section>
    </s-page>
  );
}

/** One code. Its own component so its check result lands on its own row. */
function ReferralRow({ referral }: { referral: ReferralRecord }) {
  const fetcher = useFetcher<ReferralsActionData>();
  const checking = fetcher.state !== "idle";

  const check = () => {
    const formData = new FormData();
    formData.set("intent", "checkConversions");
    formData.set("id", referral.id);
    fetcher.submit(formData, { method: "post" });
  };

  return (
    <li className={styles.recordItem}>
      <div className={styles.recordBody}>
        <span className={styles.recordTitle}>{referral.referrerName || referral.referrerEmail}</span>
        {/* The code is the thing the merchant has to pass on, so it is set apart and selects
            as a whole rather than being a <strong> mid-sentence. */}
        <span className={styles.codeChip}>{referral.code}</span>
        <span className={styles.recordSub}>
          {referral.conversionCount} order{referral.conversionCount === 1 ? "" : "s"} used it ·{" "}
          {referral.rewardedCount} reward{referral.rewardedCount === 1 ? "" : "s"} issued
        </span>
        <span className={styles.recordSub} role="status" aria-live="polite">
          {fetcher.data ? (fetcher.data.ok ? fetcher.data.message : fetcher.data.error) : ""}
        </span>
      </div>
      <div className={styles.recordActions}>
        <s-button variant="secondary" onClick={check} {...(checking ? { disabled: true } : {})}>
          {checking ? "Checking…" : "Check for new orders"}
        </s-button>
      </div>
    </li>
  );
}
