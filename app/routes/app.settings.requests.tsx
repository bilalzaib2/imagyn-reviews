import { useEffect, useState } from "react";
import { useFetcher, useLoaderData, useRouteError } from "react-router";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { Checkbox, Frame, Select, TextField, Toast } from "@shopify/polaris";
import { Button } from "../components/ui/Button";
import { ContextualSaveBar } from "../components/ui/ContextualSaveBar";
import { Section } from "../components/ui/Section";
import { Banner } from "../components/ui/Banner";
import { authenticateAdminDeduped } from "../services/auth-dedupe.server";
import { getOrCreateStore, updateAutoRequestSettings, updateReminderSettings } from "../services/store.server";
import { sendTestReviewRequestEmail } from "../services/notifications/testEmail.server";
import { getStorePermissions } from "../services/permissions";
import { emailTemplateService } from "../services/emailTemplate.server";
import { resolveSenderIdentity } from "../services/emailSenderIdentity.server";
import { ORDER_AUTOMATION_ENABLED, SHOPIFY_PROTECTED_CUSTOMER_DATA_APPROVED } from "../config/features";
import { RequestSchedulingScreen } from "../components/settings/RequestSchedulingScreen";
import { useRedesignEnabled } from "../components/ui/useRedesignEnabled";
import styles from "../styles/app.management.module.css";

// Settings > Review Collection > Request Scheduling. Split out of the former single
// app.settings.tsx (now the Settings workspace shell — see app.settings.tsx) — same
// loader/action logic, unchanged, just scoped to its own route so it has its own place in
// the workspace's secondary nav instead of sharing one page with Moderation Rules.
type LoaderData = {
  autoRequestEnabled: boolean;
  autoRequestDelayDays: number;
  planIncludesAutomaticRequests: boolean;
  reminderEmailsEnabled: boolean;
  planIncludesEmailReminders: boolean;
  reminder1DelayDays: number;
  reminderFinalDelayDays: number;
};

type ActionData = {
  ok: boolean;
  error?: string;
  message?: string;
};

export const loader = async ({ request }: LoaderFunctionArgs): Promise<LoaderData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);
  const permissions = await getStorePermissions(store.id);

  return {
    autoRequestEnabled: store.autoRequestEnabled,
    autoRequestDelayDays: store.autoRequestDelayDays,
    planIncludesAutomaticRequests: permissions.canUseAutomaticReviewRequests,
    reminderEmailsEnabled: store.reminderEmailsEnabled,
    planIncludesEmailReminders: permissions.canUseEmailReminders,
    reminder1DelayDays: store.reminder1DelayDays,
    reminderFinalDelayDays: store.reminderFinalDelayDays,
  };
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);

  const formData = await request.formData();
  const intent = String(formData.get("_intent") || "");

  if (intent === "send-test-email") {
    const testEmail = String(formData.get("testEmail") || "").trim();

    if (!EMAIL_PATTERN.test(testEmail)) {
      return { ok: false, error: "Enter a valid email address." };
    }

    try {
      // Resolved the same way a real send does, so the merchant sees their actual sender.
      const content = await emailTemplateService.getActiveContent(store.id, "review_request");
      await sendTestReviewRequestEmail(testEmail, store.id, store.name, {
        senderIdentity: resolveSenderIdentity(store, await getStorePermissions(store.id), content.replyToEmail),
        branding: store,
      });
      return { ok: true, message: `Test email sent to ${testEmail}.` };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Unable to send test email." };
    }
  }

  if (intent === "save-reminders") {
    const permissions = await getStorePermissions(store.id);
    if (!permissions.canUseEmailReminders) {
      return { ok: false, error: "Automatic Reminder Emails require the Pro plan." };
    }

    const reminder1DelayDays = Number(formData.get("reminder1DelayDays") || "3");
    const reminderFinalDelayDays = Number(formData.get("reminderFinalDelayDays") || "7");

    if (!Number.isInteger(reminder1DelayDays) || reminder1DelayDays < 1) {
      return { ok: false, error: "Reminder #1 delay must be at least 1 day." };
    }
    if (!Number.isInteger(reminderFinalDelayDays) || reminderFinalDelayDays < 1) {
      return { ok: false, error: "Final Reminder delay must be at least 1 day." };
    }
    if (reminderFinalDelayDays <= reminder1DelayDays) {
      return { ok: false, error: "Final Reminder must be scheduled after Reminder #1." };
    }

    try {
      await updateReminderSettings(store.id, {
        reminderEmailsEnabled: formData.get("reminderEmailsEnabled") === "true",
        reminder1DelayDays,
        reminderFinalDelayDays,
      });
      return { ok: true, message: "Reminder Emails settings saved." };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Unable to save Reminder Emails settings." };
    }
  }

  if (!ORDER_AUTOMATION_ENABLED) {
    return { ok: false, error: "Automatic review requests are not available yet." };
  }

  // Automatic review requests are Free-tier (see permissions.ts) — this defensive check exists
  // so a future plan/permission change can gate it without a second enforcement point, not
  // because it's Pro-only today (every plan currently has canUseAutomaticReviewRequests: true).
  const permissions = await getStorePermissions(store.id);
  if (!permissions.canUseAutomaticReviewRequests) {
    return { ok: false, error: "Automatic review requests are disabled for this store's plan." };
  }

  const autoRequestEnabled = formData.get("autoRequestEnabled") === "true";
  const autoRequestDelayDays = Number(formData.get("autoRequestDelayDays") || "0");

  if (!Number.isFinite(autoRequestDelayDays) || autoRequestDelayDays < 0) {
    return { ok: false, error: "Delay must be a positive number of days." };
  }

  try {
    await updateAutoRequestSettings(store.id, { autoRequestEnabled, autoRequestDelayDays });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unable to save settings." };
  }
};

// Only one real trigger type is wired today ("fulfillment" — webhooks.fulfillments.create.tsx).
// The other four mirror Judge.me's information architecture as a roadmap signal, not a working
// control — each would need its own webhook subscription (orders/create, orders/paid,
// fulfillments/create is already the "Fulfilled" trigger, a delivery-confirmation signal, and
// an archive/cancellation signal), and every one of those topics carries the same customer PII
// that requires Shopify's Protected Customer Data approval "Fulfilled" is already waiting on.
// The Select itself stays disabled (see below) so a merchant can never actually select one of
// the "Coming soon" options — this is deliberately not a decorative-but-functional control.
// Store.autoRequestTrigger is a plain string precisely so adding a real trigger later is a
// config addition here, not a schema change.
const TRIGGER_OPTIONS = [
  { label: "After order created (Coming soon)", value: "created" },
  { label: "After order paid (Coming soon)", value: "paid" },
  { label: "After fulfillment", value: "fulfillment" },
  { label: "After delivery (Coming soon)", value: "delivered" },
  { label: "After order archived (Coming soon)", value: "archived" },
];

/** One route, two renderings, chosen per store by the redesign flag. */
export default function SettingsRequestsPage() {
  const redesign = useRedesignEnabled();

  return redesign ? <RequestSchedulingScreen /> : <LegacySettingsRequestsPage />;
}

function LegacySettingsRequestsPage() {
  const {
    autoRequestEnabled,
    autoRequestDelayDays,
    planIncludesAutomaticRequests,
    reminderEmailsEnabled,
    planIncludesEmailReminders,
    reminder1DelayDays,
    reminderFinalDelayDays,
  } = useLoaderData<typeof loader>();

  const saveFetcher = useFetcher<ActionData>();
  const isSaving = saveFetcher.state !== "idle";
  const isAutomationAvailable = ORDER_AUTOMATION_ENABLED && planIncludesAutomaticRequests;

  const [enabled, setEnabled] = useState(autoRequestEnabled);
  const [delayDays, setDelayDays] = useState(String(autoRequestDelayDays));
  const [toast, setToast] = useState<{ content: string; error?: boolean } | null>(null);

  const testEmailFetcher = useFetcher<ActionData>();
  const isSendingTestEmail = testEmailFetcher.state !== "idle";
  const [testEmail, setTestEmail] = useState("");

  const reminderFetcher = useFetcher<ActionData>();
  const isSavingReminders = reminderFetcher.state !== "idle";
  const [remindersEnabled, setRemindersEnabled] = useState(reminderEmailsEnabled);
  const [reminder1Days, setReminder1Days] = useState(String(reminder1DelayDays));
  const [reminderFinalDays, setReminderFinalDays] = useState(String(reminderFinalDelayDays));

  useEffect(() => {
    if (!saveFetcher.data) return;
    if (!saveFetcher.data.ok) {
      setToast({ content: saveFetcher.data.error || "Unable to save settings.", error: true });
      return;
    }
    setToast({ content: "Automation settings saved." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveFetcher.data]);

  useEffect(() => {
    if (!testEmailFetcher.data) return;
    if (!testEmailFetcher.data.ok) {
      setToast({ content: testEmailFetcher.data.error || "Unable to send test email.", error: true });
      return;
    }
    setToast({ content: testEmailFetcher.data.message || "Test email sent." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testEmailFetcher.data]);

  useEffect(() => {
    if (!reminderFetcher.data) return;
    if (!reminderFetcher.data.ok) {
      setToast({ content: reminderFetcher.data.error || "Unable to save Reminder Emails settings.", error: true });
      return;
    }
    setToast({ content: reminderFetcher.data.message || "Reminder Emails settings saved." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderFetcher.data]);

  const handleSave = () => {
    const formData = new FormData();
    formData.set("_intent", "save-automation");
    formData.set("autoRequestEnabled", String(enabled));
    formData.set("autoRequestDelayDays", delayDays ?? "7");
    saveFetcher.submit(formData, { method: "post" });
  };

  const handleSendTestEmail = () => {
    const formData = new FormData();
    formData.set("_intent", "send-test-email");
    formData.set("testEmail", testEmail);
    testEmailFetcher.submit(formData, { method: "post" });
  };

  const handleSaveReminders = () => {
    const formData = new FormData();
    formData.set("_intent", "save-reminders");
    formData.set("reminderEmailsEnabled", String(remindersEnabled));
    formData.set("reminder1DelayDays", reminder1Days || "3");
    formData.set("reminderFinalDelayDays", reminderFinalDays || "7");
    reminderFetcher.submit(formData, { method: "post" });
  };

  // Real summary of the exact configuration about to be saved — recomputed from the same state
  // the form submits, never a separate hardcoded sentence that could drift from reality.
  const scheduleSummary = isAutomationAvailable
    ? `Customers receive their first review request ${delayDays || "0"} day${delayDays === "1" ? "" : "s"} after fulfillment${
        planIncludesEmailReminders && remindersEnabled
          ? `, followed by reminders ${reminder1Days || "0"} and ${reminderFinalDays || "0"} days after that request (if it hasn't been reviewed yet).`
          : "."
      }`
    : null;

  // Two independent sections (automation, reminders), each with its own real Save action —
  // one shared save bar covers both, since a merchant editing this page thinks of it as one
  // "Request Scheduling" form, not two. Save only submits whichever section actually changed.
  const hasAutomationChanges = enabled !== autoRequestEnabled || delayDays !== String(autoRequestDelayDays);
  const hasReminderChanges =
    remindersEnabled !== reminderEmailsEnabled ||
    reminder1Days !== String(reminder1DelayDays) ||
    reminderFinalDays !== String(reminderFinalDelayDays);
  const hasUnsavedChanges = hasAutomationChanges || hasReminderChanges;

  const handleSaveAll = () => {
    if (hasAutomationChanges) handleSave();
    if (hasReminderChanges) handleSaveReminders();
  };

  const handleDiscardAll = () => {
    setEnabled(autoRequestEnabled);
    setDelayDays(String(autoRequestDelayDays));
    setRemindersEnabled(reminderEmailsEnabled);
    setReminder1Days(String(reminder1DelayDays));
    setReminderFinalDays(String(reminderFinalDelayDays));
  };

  return (
    <>
      <ContextualSaveBar
        id="request-scheduling-save-bar"
        open={hasUnsavedChanges}
        saving={isSaving || isSavingReminders}
        onSave={handleSaveAll}
        onDiscard={handleDiscardAll}
      />
      <Section
        title="Automatic review requests"
        description="Automatically create a Review Request for every fulfilled order line item, instead of creating them by hand."
      >
        {!SHOPIFY_PROTECTED_CUSTOMER_DATA_APPROVED ? (
          <Banner tone="info">
            Pending Shopify approval: automatic review requests read order fulfillment details, which
            requires Shopify&apos;s Protected Customer Data approval for this app. This section will
            activate automatically once that&apos;s granted &mdash; manual review requests are unaffected
            and fully available today, including their full email schedule (see Reminder Emails below).
          </Banner>
        ) : !ORDER_AUTOMATION_ENABLED ? (
          <Banner tone="info">
            Approved by Shopify: this app&apos;s request to read order fulfillment details for automatic
            review requests has been approved. We&apos;re finishing turning this on &mdash; it&apos;ll
            activate here automatically, with no action needed from you. Manual review requests are
            unaffected and fully available today, including their full email schedule (see Reminder
            Emails below).
          </Banner>
        ) : !planIncludesAutomaticRequests ? (
          <Banner tone="info">Automatic review requests are disabled for this store&apos;s plan.</Banner>
        ) : null}
        <Checkbox
          label="Automatically request reviews after fulfillment"
          checked={isAutomationAvailable && enabled}
          disabled={!isAutomationAvailable}
          onChange={setEnabled}
        />
        {isAutomationAvailable && enabled ? (
          <>
            <Select
              label="Trigger"
              options={TRIGGER_OPTIONS}
              value="fulfillment"
              disabled
              helpText="Only 'After fulfillment' is available today. The other triggers each need their own Shopify webhook approval — see Settings for the current status."
              onChange={() => {}}
            />
            <TextField
              label="Send delay (days)"
              type="number"
              min={0}
              autoComplete="off"
              value={delayDays}
              onChange={setDelayDays}
              helpText="How long to wait after fulfillment before sending the review request email."
            />
          </>
        ) : null}
        <Button type="button" variant="primary" onClick={handleSave} disabled={isSaving || !isAutomationAvailable}>
          {isSaving ? "Saving…" : "Save"}
        </Button>
      </Section>

      <Section
        title="Reminder Emails"
        description="The full automatic email schedule for every review request — sent whether the request was created manually or automatically above. Stops immediately once a review is submitted."
      >
        <p className={styles.settingsGroupLabel}>Email schedule</p>
        <p className={styles.mutedText}>Initial request — sent as soon as the review request is created (see delay above).</p>

        {!planIncludesEmailReminders ? (
          <Banner tone="info">
            Reminder emails require the Pro plan. <a href="/app/billing">Upgrade to Pro</a> to turn
            them on. The initial review request email above always sends regardless of plan.
          </Banner>
        ) : null}
        <Checkbox
          label="Automatically send reminder emails"
          checked={planIncludesEmailReminders && remindersEnabled}
          disabled={!planIncludesEmailReminders}
          onChange={setRemindersEnabled}
          helpText="Only requests sent after this is turned on are ever eligible — existing requests are never swept up retroactively."
        />
        {planIncludesEmailReminders && remindersEnabled ? (
          <>
            <TextField
              label="Reminder #1"
              type="number"
              min={1}
              autoComplete="off"
              value={reminder1Days}
              onChange={setReminder1Days}
              suffix="days after the initial request"
            />
            <TextField
              label="Final Reminder"
              type="number"
              min={1}
              autoComplete="off"
              value={reminderFinalDays}
              onChange={setReminderFinalDays}
              suffix="days after the initial request"
              error={
                Number(reminderFinalDays) > 0 && Number(reminder1Days) > 0 && Number(reminderFinalDays) <= Number(reminder1Days)
                  ? "Must be scheduled after Reminder #1."
                  : undefined
              }
            />
          </>
        ) : null}
        {/* Both reminders are computed from the initial request's own sentAt directly, not
            chained off each other (see reviewRequestScheduler.server.ts) — worded this way
            rather than "N days after Reminder #1" so the copy matches what actually happens: a
            reminder still fires on schedule even if an earlier one failed or was suppressed. */}
        {scheduleSummary ? <p className={styles.mutedText}>{scheduleSummary}</p> : null}
        <p className={styles.mutedText}>
          Edit the content of all three emails (Review Request, Reminder #1, Final Reminder) in{" "}
          <a href="/app/email-studio">Email Studio</a>.
        </p>
        <Button
          type="button"
          variant="primary"
          onClick={handleSaveReminders}
          disabled={
            isSavingReminders ||
            !planIncludesEmailReminders ||
            (remindersEnabled && Number(reminderFinalDays) > 0 && Number(reminder1Days) > 0 && Number(reminderFinalDays) <= Number(reminder1Days))
          }
        >
          {isSavingReminders ? "Saving…" : "Save"}
        </Button>
      </Section>

      <div className={styles.diagnosticsBlock}>
        <Section
          title="Diagnostics"
          description="Send a real test email using the same template and provider real review requests use — useful when troubleshooting delivery, not something you need to touch day-to-day."
        >
          <TextField
            label="Send test email to"
            type="email"
            autoComplete="off"
            placeholder="you@example.com"
            value={testEmail}
            onChange={setTestEmail}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={handleSendTestEmail}
            disabled={isSendingTestEmail || !testEmail}
          >
            {isSendingTestEmail ? "Sending…" : "Send Test Email"}
          </Button>
        </Section>
      </div>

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
