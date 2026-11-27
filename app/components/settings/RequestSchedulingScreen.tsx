// Request scheduling, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. The trigger select is gone. It offered five options, four of them labelled "Coming
//     soon", and the control was disabled so none could be chosen — a select that cannot
//     select. Only one trigger is wired (webhooks.fulfillments.create.tsx), so the screen says
//     which one it is. Store.autoRequestTrigger stays a plain string, so adding a real trigger
//     later remains a config change rather than a schema one.
//  2. The schedule is drawn as what it is: three emails on a timeline, with the real day
//     numbers from the fields above it. The sentence that shipped said the same thing in prose
//     and still could not show that both reminders count from the initial request rather than
//     from each other.
//  3. Three Save buttons became one. The two sections still post their own intents — and only
//     the ones that actually changed — but a merchant sees one Save.
//
// WHAT DID NOT CHANGE
//
// The three intents (save-automation, save-reminders, send-test-email), their field names, the
// Pro gate on reminders, and the final-after-first validation. The two feature flags still
// decide whether automation is offered at all, and each still explains itself.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { showToast } from "../ui/toast";
import { ORDER_AUTOMATION_ENABLED, SHOPIFY_PROTECTED_CUSTOMER_DATA_APPROVED } from "../../config/features";
import styles from "../../styles/app.settings-form.next.module.css";

/** Exactly what app/routes/app.settings.requests.tsx's loader returns. */
export interface RequestSchedulingScreenData {
  autoRequestEnabled: boolean;
  autoRequestDelayDays: number;
  planIncludesAutomaticRequests: boolean;
  reminderEmailsEnabled: boolean;
  planIncludesEmailReminders: boolean;
  reminder1DelayDays: number;
  reminderFinalDelayDays: number;
}

type SchedulingActionData = { ok: boolean; error?: string; message?: string };

export function RequestSchedulingScreen() {
  const {
    autoRequestEnabled,
    autoRequestDelayDays,
    planIncludesAutomaticRequests,
    reminderEmailsEnabled,
    planIncludesEmailReminders,
    reminder1DelayDays,
    reminderFinalDelayDays,
  } = useLoaderData() as RequestSchedulingScreenData;

  const automationFetcher = useFetcher<SchedulingActionData>();
  const reminderFetcher = useFetcher<SchedulingActionData>();
  const testFetcher = useFetcher<SchedulingActionData>();

  const [enabled, setEnabled] = useState(autoRequestEnabled);
  const [delayDays, setDelayDays] = useState(String(autoRequestDelayDays));
  const [remindersEnabled, setRemindersEnabled] = useState(reminderEmailsEnabled);
  const [reminder1Days, setReminder1Days] = useState(String(reminder1DelayDays));
  const [reminderFinalDays, setReminderFinalDays] = useState(String(reminderFinalDelayDays));
  const [testEmail, setTestEmail] = useState("");

  const automationAvailable = ORDER_AUTOMATION_ENABLED && planIncludesAutomaticRequests;
  const saving = automationFetcher.state !== "idle" || reminderFetcher.state !== "idle";
  const sendingTest = testFetcher.state !== "idle";

  const saveError =
    (automationFetcher.data && !automationFetcher.data.ok ? automationFetcher.data.error : null) ??
    (reminderFetcher.data && !reminderFetcher.data.ok ? reminderFetcher.data.error : null);
  const testError = testFetcher.data && !testFetcher.data.ok ? testFetcher.data.error : null;
  const testSent = testFetcher.data?.ok ? testFetcher.data.message : null;

  useEffect(() => {
    if (automationFetcher.data?.ok) showToast("Automatic requests saved.");
  }, [automationFetcher.data]);

  useEffect(() => {
    if (reminderFetcher.data?.ok) showToast(reminderFetcher.data.message || "Reminders saved.");
  }, [reminderFetcher.data]);

  // The same rule the action enforces. Shown on the field rather than only rejected on save,
  // so a merchant is not told after the fact.
  const reminderOrderInvalid =
    Number(reminderFinalDays) > 0 && Number(reminder1Days) > 0 && Number(reminderFinalDays) <= Number(reminder1Days);

  const automationChanged = enabled !== autoRequestEnabled || delayDays !== String(autoRequestDelayDays);
  const remindersChanged =
    remindersEnabled !== reminderEmailsEnabled ||
    reminder1Days !== String(reminder1DelayDays) ||
    reminderFinalDays !== String(reminderFinalDelayDays);
  const dirty = automationChanged || remindersChanged;

  const saveAutomation = () => {
    const formData = new FormData();
    formData.set("_intent", "save-automation");
    formData.set("autoRequestEnabled", String(enabled));
    formData.set("autoRequestDelayDays", delayDays || "0");
    automationFetcher.submit(formData, { method: "post" });
  };

  const saveReminders = () => {
    const formData = new FormData();
    formData.set("_intent", "save-reminders");
    formData.set("reminderEmailsEnabled", String(remindersEnabled));
    formData.set("reminder1DelayDays", reminder1Days || "3");
    formData.set("reminderFinalDelayDays", reminderFinalDays || "7");
    reminderFetcher.submit(formData, { method: "post" });
  };

  // Only the section that changed is posted. Saving an unchanged reminders section on a Free
  // store would come back with the Pro error for something the merchant never touched.
  const save = () => {
    if (automationChanged) saveAutomation();
    if (remindersChanged) saveReminders();
  };

  const discard = () => {
    setEnabled(autoRequestEnabled);
    setDelayDays(String(autoRequestDelayDays));
    setRemindersEnabled(reminderEmailsEnabled);
    setReminder1Days(String(reminder1DelayDays));
    setReminderFinalDays(String(reminderFinalDelayDays));
  };

  const sendTest = () => {
    const formData = new FormData();
    formData.set("_intent", "send-test-email");
    formData.set("testEmail", testEmail);
    testFetcher.submit(formData, { method: "post" });
  };

  const remindersOn = planIncludesEmailReminders && remindersEnabled;

  return (
    <s-page heading="Request scheduling" inlineSize="large">
      <ContextualSaveBar
        id="request-scheduling-save-bar"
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
          When review requests go out, and how many times you ask.
        </s-paragraph>
      </div>

      {saveError ? (
        <s-section>
          <s-banner tone="critical" heading="That could not be saved">
            <s-paragraph>{saveError}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      {/* ------------------------------------------------- The schedule, drawn */}
      <s-section heading="What a customer receives">
        <ol className={styles.timeline}>
          <li className={styles.timelineItem}>
            <span className={styles.timelineDay}>
              {automationAvailable ? `Day ${delayDays || "0"}` : "When you send it"}
            </span>
            <span className={styles.timelineBody}>
              <span className={styles.timelineTitle}>Review request</span>
              <span className={styles.timelineNote}>
                {automationAvailable
                  ? `Sent ${delayDays || "0"} day${delayDays === "1" ? "" : "s"} after the order is fulfilled.`
                  : "Created by you from the Requests screen, and sent straight away."}
              </span>
            </span>
          </li>

          {/* Both reminders are computed from the initial request's own sentAt, not chained off
              each other — see reviewRequestScheduler.server.ts. The day labels say "after the
              request" for that reason: a reminder still fires on schedule if an earlier one
              failed or was suppressed. */}
          <li className={`${styles.timelineItem} ${remindersOn ? "" : styles.timelineItemOff}`}>
            <span className={styles.timelineDay}>
              {remindersOn ? `+${reminder1Days || "0"} days` : "Off"}
            </span>
            <span className={styles.timelineBody}>
              <span className={styles.timelineTitle}>First reminder</span>
              <span className={styles.timelineNote}>
                {remindersOn
                  ? `${reminder1Days || "0"} days after the request, if there is still no review.`
                  : "Not sent."}
              </span>
            </span>
          </li>

          <li className={`${styles.timelineItem} ${remindersOn ? "" : styles.timelineItemOff}`}>
            <span className={styles.timelineDay}>
              {remindersOn ? `+${reminderFinalDays || "0"} days` : "Off"}
            </span>
            <span className={styles.timelineBody}>
              <span className={styles.timelineTitle}>Last reminder</span>
              <span className={styles.timelineNote}>
                {remindersOn
                  ? `${reminderFinalDays || "0"} days after the request. Nothing is sent after this.`
                  : "Not sent."}
              </span>
            </span>
          </li>
        </ol>

        <p className={styles.note}>
          Reminders stop the moment a review arrives. Write all three emails in{" "}
          <s-link href="/app/email-studio">Email Studio</s-link>.
        </p>
      </s-section>

      {/* ------------------------------------------------- Automatic requests */}
      <s-section heading="Ask automatically after every order">
        {!SHOPIFY_PROTECTED_CUSTOMER_DATA_APPROVED ? (
          <s-banner tone="info" heading="Waiting on Shopify">
            <s-paragraph>
              Creating requests automatically means reading each order&apos;s fulfillment details,
              which needs Shopify&apos;s Protected Customer Data approval for this app. This section
              switches on by itself once that is granted. Sending requests by hand is unaffected,
              reminders included.
            </s-paragraph>
          </s-banner>
        ) : !ORDER_AUTOMATION_ENABLED ? (
          <s-banner tone="info" heading="Approved, and nearly ready">
            <s-paragraph>
              Shopify has approved this app for order fulfillment details. We are finishing the work
              to turn this on; it will appear here with nothing needed from you. Sending requests by
              hand is unaffected.
            </s-paragraph>
          </s-banner>
        ) : !planIncludesAutomaticRequests ? (
          <s-banner tone="info" heading="Not on this plan">
            <s-paragraph>Automatic review requests are not included in this store&apos;s plan.</s-paragraph>
          </s-banner>
        ) : null}

        <s-switch
          label="Create a review request for every fulfilled order"
          details={
            automationAvailable
              ? "One request per line item, created the moment Shopify tells us the order was fulfilled."
              : undefined
          }
          checked={automationAvailable && enabled}
          {...(automationAvailable ? {} : { disabled: true })}
          onChange={(event) => setEnabled((event.target as HTMLInputElement).checked)}
        />

        {automationAvailable && enabled ? (
          <div className={styles.group}>
            {/* No trigger select. One trigger is wired — fulfillment — and a select offering
                four options it refuses to let anyone choose is worse than a sentence. */}
            <p className={styles.note}>
              <strong className={styles.noteTitle}>Triggered by fulfillment</strong>
              Shopify notifies this app when an order is fulfilled, and that is what starts the
              clock below. It is the only trigger available today.
            </p>

            <s-number-field
              label="Wait this many days before sending"
              details="Give the parcel time to arrive. Zero sends as soon as the order is fulfilled."
              min={0}
              value={delayDays}
              onInput={(event) => setDelayDays((event.target as HTMLInputElement).value)}
            />
          </div>
        ) : null}
      </s-section>

      {/* ------------------------------------------------- Reminders */}
      <s-section heading="Ask again if there is no review">
        {!planIncludesEmailReminders ? (
          <s-banner tone="info" heading="Reminders need Pro">
            <s-paragraph>
              The initial review request always sends, on every plan. The two reminders are a Pro
              feature.
            </s-paragraph>
            <div className={styles.bannerActions}>
              <s-button variant="secondary" href="/app/billing">
                See plans
              </s-button>
            </div>
          </s-banner>
        ) : null}

        <s-switch
          label="Send two reminders"
          details="Only requests created after you turn this on are eligible. Requests already out are never swept up retroactively."
          checked={remindersOn}
          {...(planIncludesEmailReminders ? {} : { disabled: true })}
          onChange={(event) => setRemindersEnabled((event.target as HTMLInputElement).checked)}
        />

        {remindersOn ? (
          <div className={styles.group}>
            <div className={styles.fieldGrid}>
              <s-number-field
                label="First reminder"
                details="Days after the request."
                min={1}
                value={reminder1Days}
                onInput={(event) => setReminder1Days((event.target as HTMLInputElement).value)}
              />
              <s-number-field
                label="Last reminder"
                details="Days after the request, not after the first reminder."
                min={1}
                value={reminderFinalDays}
                onInput={(event) => setReminderFinalDays((event.target as HTMLInputElement).value)}
                {...(reminderOrderInvalid ? { error: "Must be later than the first reminder." } : {})}
              />
            </div>
          </div>
        ) : null}
      </s-section>

      {/* ------------------------------------------------- Save */}
      {/* Only while there is something to save, and not in a card of its own. A section holding
          nothing but a disabled Save read as an empty box in the real admin. The App Bridge
          save bar is the primary save; this row is its in-page twin. */}
      {dirty ? (
        <div className={styles.saveRow}>
          <s-button
            variant="primary"
            onClick={save}
            {...(saving || !dirty || reminderOrderInvalid ? { disabled: true } : {})}
          >
            {saving ? "Saving…" : "Save"}
          </s-button>
          {dirty ? (
            <s-button variant="secondary" onClick={discard} {...(saving ? { disabled: true } : {})}>
              Discard
            </s-button>
          ) : null}
          <span className={styles.saveNote} role="status" aria-live="polite">
            {reminderOrderInvalid
              ? "Fix the reminder days before saving."
              : dirty
                ? "You have unsaved changes."
                : ""}
          </span>
        </div>
      ) : null}

      {/* ------------------------------------------------- Diagnostics */}
      <s-section heading="Send yourself a test">
        <s-paragraph color="subdued">
          A real email, through the same template and the same provider a real request uses — so
          what arrives is what a customer would get.
        </s-paragraph>

        <div className={styles.group}>
          <s-email-field
            label="Send it to"
            placeholder="you@example.com"
            value={testEmail}
            onInput={(event) => setTestEmail((event.target as HTMLInputElement).value)}
            {...(testError ? { error: testError } : {})}
          />
          <div className={styles.row}>
            <s-button
              variant="secondary"
              onClick={sendTest}
              {...(sendingTest || !testEmail ? { disabled: true } : {})}
            >
              {sendingTest ? "Sending…" : "Send test email"}
            </s-button>
            <span className={styles.saveNote} role="status" aria-live="polite">
              {testSent ?? ""}
            </span>
          </div>
        </div>
      </s-section>
    </s-page>
  );
}
