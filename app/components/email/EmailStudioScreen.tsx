// Email Studio, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. Ten sections stacked in one column before the preview — template style, delivery,
//     content mode, content, sections, sender identity, shared branding, template branding,
//     design, test and reuse — with the store-wide settings (sender, shared logo) between the
//     per-template ones, so a merchant could not tell which edits belonged to the email on
//     screen. Now: this email's own settings, as disclosures in the order they appear in an
//     inbox; then, separately and labelled as such, the settings every email shares.
//  2. Switching template with unsaved changes, and "Restore default", both asked through
//     window.confirm — a browser dialog inside an iframe. Restore is an s-modal. Switching
//     template is a link like any other; App Bridge's save bar owns the leave confirmation,
//     which is what it is for.
//  3. The section reorder buttons were ↑ and ↓ glyphs. They are labelled buttons.
//  4. Validation errors paused the preview with a count — "fix the 2 issues listed above" —
//     but nothing listed them above. They are listed now, next to the paused preview.
//
// WHAT DID NOT CHANGE
//
// Every intent and every field. The draft is serialised by contentToFormData, the same
// function the legacy screen now uses, so the two cannot post different shapes. Validation is
// the same validateContent the action runs. The preview is the server's own render of the
// draft, in a sandboxed srcdoc frame, debounced at 400ms. SVG logos are still validated
// server-side and rasterised to PNG here, because no mainstream inbox renders SVG. The one
// Pro field — removing "Powered by" — is still also enforced server-side.
import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher, useLoaderData, useLocation } from "react-router";

import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { showToast } from "../ui/toast";
import { useOverlay } from "../ui/useOverlay";
import { TemplateGallery } from "./TemplateGallery";
import {
  DENSITY_OPTIONS,
  FONT_OPTIONS,
  SIZE_OPTIONS,
  TEMPLATE_TABS,
  THEME_OPTIONS,
  contentToFormData,
  isReminderType,
  rasterizeSvgToPng,
  validateContent,
  type LogoSlot,
} from "./emailStudio.shared";
import {
  CONTENT_WIDTH_RANGE,
  CORNER_RADIUS_RANGE,
  DEFAULT_ACCENT_COLOR,
  EMAIL_SECTION_LABELS,
  LOGO_WIDTH_RANGE,
  normalizeEmailSections,
  variablesForType,
  type EmailSectionId,
  type EmailTemplateContent,
  type EmailTemplateType,
  type EmailTheme,
} from "../../services/email.shared";
import { MAX_SENDER_NAME_LENGTH, type SenderIdentity } from "../../services/emailSenderIdentity.shared";
import { logoForTheme, resolveEmailLogo, type SharedEmailBranding } from "../../services/emailBranding.shared";
import {
  applyEmailTemplatePreset,
  matchEmailTemplatePreset,
  type EmailTemplatePresetId,
} from "../../services/emailTemplatePresets";
import { MAX_SVG_SIZE_BYTES, SVG_MIME_TYPE } from "../../services/logoUpload.shared";
import styles from "../../styles/app.email-studio.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

const RESTORE_MODAL = "email-restore-modal";

/** Exactly what app/routes/app.email-studio.tsx's loader returns. */
export interface EmailStudioScreenData {
  type: EmailTemplateType;
  content: EmailTemplateContent;
  storeName: string;
  canUseCustomBranding: boolean;
  canUseEmailReminders: boolean;
  canUseBrandedEmailSender: boolean;
  emailSenderName: string | null;
  senderIdentity: SenderIdentity;
  sharedBranding: SharedEmailBranding;
}

type EmailActionData =
  | { ok: true; intent: "save" }
  | { ok: true; intent: "save-sender-identity"; emailSenderName: string | null; senderIdentity: SenderIdentity }
  | { ok: true; intent: "reset"; content: EmailTemplateContent }
  | { ok: true; intent: "preview"; html: string }
  | { ok: true; intent: "upload-logo"; slot: LogoSlot; url: string }
  | { ok: true; intent: "save-shared-branding"; emailLogoUrl: string | null; emailLogoDarkUrl: string | null }
  | { ok: true; intent: "validate-svg"; svg: string }
  | { ok: true; intent: "send-test"; to: string }
  | { ok: true; intent: "duplicate"; targetType: EmailTemplateType }
  | { ok: false; intent: string; error: string };

type TextField = "subject" | "previewText" | "heading" | "bodyText" | "closingText" | "starsPrompt" | "customHtml";

/** Where a logo upload's URL is written: into this template's draft, or the store-wide pair. */
type LogoTarget = "template" | "shared";

export function EmailStudioScreen() {
  const {
    type,
    content: loaded,
    storeName,
    canUseCustomBranding,
    canUseEmailReminders,
    canUseBrandedEmailSender,
    emailSenderName,
    senderIdentity,
    sharedBranding,
  } = useLoaderData() as EmailStudioScreenData;
  const location = useLocation();

  const saveFetcher = useFetcher<EmailActionData>();
  const resetFetcher = useFetcher<EmailActionData>();
  const previewFetcher = useFetcher<EmailActionData>();
  const uploadFetcher = useFetcher<EmailActionData>();
  const testFetcher = useFetcher<EmailActionData>();
  const duplicateFetcher = useFetcher<EmailActionData>();
  const senderFetcher = useFetcher<EmailActionData>();
  const brandingFetcher = useFetcher<EmailActionData>();

  const [draft, setDraft] = useState<EmailTemplateContent>(loaded);
  const [previewTheme, setPreviewTheme] = useState<EmailTheme>(loaded.theme);
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");
  const [previewHtml, setPreviewHtml] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [duplicateTarget, setDuplicateTarget] = useState<EmailTemplateType>(
    type === "review_request" ? "reminder_1" : "review_request",
  );
  const [rasterising, setRasterising] = useState<LogoSlot | null>(null);
  // Keeps the merchant's own button colours when applying a style. On by default once they
  // have an accent of their own; off while the template is still on the shipped charcoal,
  // where taking the style's colour is the point of picking it.
  const [preserveColors, setPreserveColors] = useState(loaded.accentColor !== DEFAULT_ACCENT_COLOR);

  const [sharedLogos, setSharedLogos] = useState(sharedBranding);
  const [senderName, setSenderName] = useState(emailSenderName ?? "");
  const [savedIdentity, setSavedIdentity] = useState(senderIdentity);

  const uploadTarget = useRef<LogoTarget>("template");
  const restoreModal = useOverlay(RESTORE_MODAL);

  const busy =
    saveFetcher.state !== "idle" ||
    resetFetcher.state !== "idle" ||
    uploadFetcher.state !== "idle" ||
    testFetcher.state !== "idle" ||
    duplicateFetcher.state !== "idle" ||
    rasterising !== null;
  const saving = saveFetcher.state !== "idle";

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(loaded), [draft, loaded]);
  const errors = useMemo(() => validateContent(draft, type), [draft, type]);
  const variables = useMemo(() => variablesForType(type), [type]);
  const starsOn = draft.sections.some((section) => section.id === "stars" && section.enabled);
  const activePresetId = useMemo(() => matchEmailTemplatePreset(draft), [draft]);
  const senderError = senderFetcher.data && !senderFetcher.data.ok ? senderFetcher.data.error : null;
  const saveError = saveFetcher.data && !saveFetcher.data.ok ? saveFetcher.data.error : null;

  // The draft follows the template, not the loader object. useLoaderData returns a fresh
  // object after every revalidation, and keying on it made a debounced preview POST reset the
  // draft to the saved values — the legacy screen's own comment records that incident. This is
  // the same fix: reset only when a DIFFERENT template is loaded.
  const loadedType = useRef(type);
  useEffect(() => {
    if (loadedType.current === type) return;
    loadedType.current = type;
    setDraft(loaded);
    setPreviewTheme(loaded.theme);
    setPreserveColors(loaded.accentColor !== DEFAULT_ACCENT_COLOR);
  }, [type, loaded]);

  const set = <K extends keyof EmailTemplateContent>(key: K, value: EmailTemplateContent[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const insertVariable = (field: TextField, token: string) =>
    setDraft((current) => ({ ...current, [field]: `${current[field]}${current[field] ? " " : ""}${token}` }));

  const post = (fetcher: ReturnType<typeof useFetcher<EmailActionData>>, intent: string, extra: Record<string, string> = {}) =>
    fetcher.submit(contentToFormData(type, draft, { _intent: intent, ...extra }), { method: "post" });

  /* ------------------------------------------------------------------ preview */

  // Debounced, because every keystroke would otherwise render a whole email on the server. A
  // draft that fails validation is rejected by the preview action anyway, so it is not sent.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (errors.length > 0) return;
      previewFetcher.submit(contentToFormData(type, draft, { _intent: "preview", previewTheme }), { method: "post" });
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, previewTheme, type, errors.length]);

  useEffect(() => {
    const data = previewFetcher.data;
    if (data?.ok && data.intent === "preview") setPreviewHtml(data.html);
  }, [previewFetcher.data]);

  /* ------------------------------------------------------------------ results */

  useEffect(() => {
    if (saveFetcher.data?.ok) showToast("Email saved.");
  }, [saveFetcher.data]);

  useEffect(() => {
    const data = resetFetcher.data;
    if (!data) return;
    if (data.ok && data.intent === "reset") {
      setDraft(data.content);
      restoreModal.hide();
      showToast("Back to the original email.");
    } else if (!data.ok) {
      showToast(data.error, { isError: true });
    }
  }, [resetFetcher.data, restoreModal]);

  useEffect(() => {
    const data = uploadFetcher.data;
    if (!data) return;
    if (!data.ok) {
      showToast(data.error, { isError: true });
      return;
    }
    if (data.intent !== "upload-logo") return;

    if (uploadTarget.current === "shared") {
      // Store-wide, so it is saved at once and never written into this template's draft —
      // that would recreate the per-template copy the shared logo exists to remove.
      persistSharedLogos(
        data.slot === "dark" ? { ...sharedLogos, emailLogoDarkUrl: data.url } : { ...sharedLogos, emailLogoUrl: data.url },
      );
      showToast("Logo saved for every email.");
    } else {
      set(data.slot === "dark" ? "logoDarkUrl" : "logoUrl", data.url);
      showToast("Logo uploaded. Save to use it.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadFetcher.data]);

  useEffect(() => {
    const data = testFetcher.data;
    if (!data) return;
    if (data.ok && data.intent === "send-test") showToast(`Test sent to ${data.to}.`);
    else if (!data.ok) showToast(data.error, { isError: true });
  }, [testFetcher.data]);

  useEffect(() => {
    const data = duplicateFetcher.data;
    if (!data) return;
    if (data.ok && data.intent === "duplicate") {
      const label = TEMPLATE_TABS.find((tab) => tab.type === data.targetType)?.label ?? "that email";
      showToast(`Copied into ${label}.`);
    } else if (!data.ok) {
      showToast(data.error, { isError: true });
    }
  }, [duplicateFetcher.data]);

  useEffect(() => {
    const data = senderFetcher.data;
    if (data?.ok && data.intent === "save-sender-identity") {
      setSenderName(data.emailSenderName ?? "");
      setSavedIdentity(data.senderIdentity);
      showToast("Sender name saved.");
    }
  }, [senderFetcher.data]);

  /* ------------------------------------------------------------------ logos */

  const persistSharedLogos = (next: SharedEmailBranding) => {
    setSharedLogos(next);
    const formData = new FormData();
    formData.set("_intent", "save-shared-branding");
    formData.set("type", type);
    formData.set("emailLogoUrl", next.emailLogoUrl ?? "");
    formData.set("emailLogoDarkUrl", next.emailLogoDarkUrl ?? "");
    brandingFetcher.submit(formData, { method: "post" });
  };

  /** A raster file uploads directly. An SVG is validated and sanitised by the server first,
   *  then rasterised to PNG here — the PNG is what actually reaches an inbox. */
  const uploadLogo = async (file: File, slot: LogoSlot, target: LogoTarget) => {
    uploadTarget.current = target;

    if (file.type !== SVG_MIME_TYPE) {
      const formData = new FormData();
      formData.set("_intent", "upload-logo");
      formData.set("type", type);
      formData.set("slot", slot);
      formData.set("logo", file);
      uploadFetcher.submit(formData, { method: "post", encType: "multipart/form-data" });
      return;
    }

    if (file.size > MAX_SVG_SIZE_BYTES) {
      showToast("SVG must be under 256KB.", { isError: true });
      return;
    }

    setRasterising(slot);
    try {
      const validate = new FormData();
      validate.set("_intent", "validate-svg");
      validate.set("type", type);
      validate.set("logo", file);

      const response = await fetch(window.location.pathname + window.location.search, { method: "POST", body: validate });
      const result = (await response.json()) as EmailActionData;
      if (!result.ok || result.intent !== "validate-svg") {
        showToast(result.ok ? "That SVG could not be read." : result.error, { isError: true });
        return;
      }

      const png = await rasterizeSvgToPng(result.svg, draft.logoWidth);
      const upload = new FormData();
      upload.set("_intent", "upload-logo");
      upload.set("type", type);
      upload.set("slot", slot);
      upload.set("logo", new File([png], (file.name || "logo").replace(/\.svg$/i, "") + ".png", { type: "image/png" }));
      uploadFetcher.submit(upload, { method: "post", encType: "multipart/form-data" });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "That SVG could not be converted. Upload a PNG instead.", {
        isError: true,
      });
    } finally {
      setRasterising(null);
    }
  };

  /* ------------------------------------------------------------------ sections */

  const moveSection = (index: number, direction: -1 | 1) =>
    setDraft((current) => {
      const next = [...current.sections];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, sections: next };
    });

  const toggleSection = (id: EmailSectionId) =>
    setDraft((current) => ({
      ...current,
      sections: normalizeEmailSections(
        current.sections.map((section) => (section.id === id ? { ...section, enabled: !section.enabled } : section)),
      ),
    }));

  const applyPreset = (presetId: EmailTemplatePresetId) =>
    setDraft((current) => applyEmailTemplatePreset(current, presetId, { preserveColors }));

  /* ------------------------------------------------------------------ derived */

  const inboxLogo = logoForTheme(resolveEmailLogo(draft, sharedLogos), draft.theme);
  const inboxSender = canUseBrandedEmailSender && senderName.trim() ? senderName.trim() : storeName;
  const senderDirty = (emailSenderName ?? "") !== senderName;
  const tabHref = (target: EmailTemplateType) => {
    const params = new URLSearchParams(appContextSearch(location.search));
    params.set("type", target);
    return `/app/email-studio?${params.toString()}`;
  };

  const variableRow = (field: TextField) => (
    <div className={styles.variables} role="group" aria-label="Insert a variable">
      {variables.map((variable) => (
        <button
          key={variable.token}
          type="button"
          className={styles.variable}
          title={variable.describe}
          onClick={() => insertVariable(field, variable.token)}
          disabled={busy}
        >
          {variable.token}
        </button>
      ))}
    </div>
  );

  return (
    <s-page heading="Email templates" inlineSize="large">
      <ContextualSaveBar
        id="email-studio-save-bar"
        open={dirty}
        saving={saving}
        onSave={() => post(saveFetcher, "save")}
        onDiscard={() => setDraft(loaded)}
      />

      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageHead}>
        <s-paragraph color="subdued">
          The emails that ask your customers for a review, remind them, and thank them. Nothing
          sends differently until you save.
        </s-paragraph>
        <div className={styles.pageActions}>
          <s-button
            variant="primary"
            onClick={() => post(saveFetcher, "save")}
            {...(!dirty || saving || errors.length > 0 ? { disabled: true } : {})}
          >
            {saving ? "Saving…" : "Save"}
          </s-button>
          <s-button variant="secondary" onClick={() => setDraft(loaded)} {...(!dirty || saving ? { disabled: true } : {})}>
            Discard
          </s-button>
        </div>
      </div>

      {/* Real links: switching template is a navigation, and App Bridge's save bar owns the
          leave confirmation. The legacy tabs asked through window.confirm. */}
      <nav className={styles.tabs} aria-label="Email templates">
        {TEMPLATE_TABS.map((tab) => (
          <a
            key={tab.type}
            href={tabHref(tab.type)}
            className={tab.type === type ? styles.tabActive : styles.tab}
            {...(tab.type === type ? { "aria-current": "page" as const } : {})}
          >
            {tab.label}
            {isReminderType(tab.type) && !canUseEmailReminders ? (
              <span className={styles.tabNote}>Sending needs Pro</span>
            ) : null}
          </a>
        ))}
      </nav>

      {isReminderType(type) && !canUseEmailReminders ? (
        <s-section>
          <s-banner tone="info" heading="You can write this now; it sends on Pro">
            <s-paragraph>
              Edit and save this reminder on any plan. Sending it automatically, after the request,
              starts when you upgrade — nothing you write here is lost in the meantime.
            </s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      {saveError ? (
        <s-section>
          <s-banner tone="critical" heading="That could not be saved">
            <s-paragraph>{saveError}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      <s-section>
        <div className={styles.layout}>
          <div className={styles.editor}>
            <h2 className={styles.columnTitle}>This email</h2>

            {/* ---------------------------------------------- Style */}
            <details className={styles.group} open>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>Style</span>
                <span className={styles.groupHint}>A finished look to start from. Your wording is kept.</span>
              </summary>
              <div className={styles.groupBody}>
                <TemplateGallery
                  activePresetId={activePresetId}
                  onApply={applyPreset}
                  preserveColors={preserveColors}
                  onPreserveColorsChange={setPreserveColors}
                  disabled={busy}
                />
              </div>
            </details>

            {/* ---------------------------------------------- Inbox */}
            <details className={styles.group} open>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>In the inbox</span>
                <span className={styles.groupHint}>Subject, preview line and where replies go</span>
              </summary>
              <div className={styles.groupBody}>
                <s-text-field
                  label="Subject"
                  value={draft.subject}
                  onInput={(event) => set("subject", (event.target as HTMLInputElement).value)}
                />
                {variableRow("subject")}
                <s-text-field
                  label="Preview line"
                  details="The snippet most inboxes show beside the subject. Leave it empty to reuse the subject."
                  value={draft.previewText}
                  onInput={(event) => set("previewText", (event.target as HTMLInputElement).value)}
                />
                {variableRow("previewText")}
                <s-email-field
                  label="Replies go to"
                  details="Leave empty to use your store's verified reply address."
                  placeholder="you@example.com"
                  value={draft.replyToEmail ?? ""}
                  onInput={(event) => set("replyToEmail", (event.target as HTMLInputElement).value || null)}
                />
                <InboxRow logo={inboxLogo} sender={inboxSender} subject={draft.subject} snippet={draft.previewText} />
              </div>
            </details>

            {/* ---------------------------------------------- Words */}
            <details className={styles.group} open>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>What it says</span>
                <span className={styles.groupHint}>The words, or your own HTML</span>
              </summary>
              <div className={styles.groupBody}>
                <s-switch
                  label="Write it in HTML myself"
                  details="Sanitised when saved and again when sent. Turn it off to use the editor."
                  checked={draft.customHtmlEnabled}
                  onChange={(event) => set("customHtmlEnabled", (event.target as HTMLInputElement).checked)}
                />

                {draft.customHtmlEnabled ? (
                  <>
                    <s-text-area
                      label="Email HTML"
                      rows={12}
                      value={draft.customHtml}
                      onInput={(event) => set("customHtml", (event.target as HTMLTextAreaElement).value)}
                    />
                    {variableRow("customHtml")}
                  </>
                ) : (
                  <>
                    <s-text-field
                      label="Heading"
                      value={draft.heading}
                      onInput={(event) => set("heading", (event.target as HTMLInputElement).value)}
                    />
                    {variableRow("heading")}
                    <s-text-area
                      label="Message"
                      rows={5}
                      value={draft.bodyText}
                      onInput={(event) => set("bodyText", (event.target as HTMLTextAreaElement).value)}
                    />
                    {variableRow("bodyText")}
                    {/* Only while the row is on: a merchant who switched the star row off
                        should not be blocked from saving by copy nobody sees. */}
                    {starsOn && type !== "reward" ? (
                      <>
                        <s-text-field
                          label="Line above the stars"
                          details="Ask for an honest rating. Wording that only invites good reviews is refused."
                          value={draft.starsPrompt}
                          onInput={(event) => set("starsPrompt", (event.target as HTMLInputElement).value)}
                        />
                        {variableRow("starsPrompt")}
                      </>
                    ) : null}
                    <s-text-field
                      label="Button"
                      value={draft.buttonText}
                      onInput={(event) => set("buttonText", (event.target as HTMLInputElement).value)}
                    />
                    <s-text-area
                      label="Sign-off"
                      rows={3}
                      value={draft.closingText}
                      onInput={(event) => set("closingText", (event.target as HTMLTextAreaElement).value)}
                    />
                    {variableRow("closingText")}
                  </>
                )}
              </div>
            </details>

            {/* ---------------------------------------------- Order */}
            {!draft.customHtmlEnabled ? (
              <details className={styles.group}>
                <summary className={styles.groupSummary}>
                  <span className={styles.groupTitle}>Order of the blocks</span>
                  <span className={styles.groupHint}>Move them, or leave some out</span>
                </summary>
                <div className={styles.groupBody}>
                  <ol className={styles.sectionList}>
                    {draft.sections.map((section, index) => {
                      const label = EMAIL_SECTION_LABELS[section.id];
                      const required = section.id === "button";
                      // The reward email's button goes to the store, not a review form, so the
                      // renderer never sends its star row. A live switch would change nothing.
                      const neverSent = section.id === "stars" && type === "reward";

                      return (
                        <li key={section.id} className={styles.sectionItem} data-off={!section.enabled || neverSent}>
                          <span className={styles.sectionName}>{label}</span>
                          <div className={styles.sectionActions}>
                            <s-button
                              variant="secondary"
                              accessibilityLabel={`Move ${label} up`}
                              onClick={() => moveSection(index, -1)}
                              {...(busy || index === 0 ? { disabled: true } : {})}
                            >
                              Up
                            </s-button>
                            <s-button
                              variant="secondary"
                              accessibilityLabel={`Move ${label} down`}
                              onClick={() => moveSection(index, 1)}
                              {...(busy || index === draft.sections.length - 1 ? { disabled: true } : {})}
                            >
                              Down
                            </s-button>
                            {required ? (
                              <span className={styles.sectionNote}>Always sent</span>
                            ) : neverSent ? (
                              <span className={styles.sectionNote}>Not on this email</span>
                            ) : (
                              <s-checkbox
                                label={`Include ${label}`}
                                checked={section.enabled}
                                {...(busy ? { disabled: true } : {})}
                                onChange={() => toggleSection(section.id)}
                              />
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  <p className={styles.hint}>
                    The button cannot be left out — without it there is no way to leave a review. The
                    product block only appears when the order has product details.
                  </p>
                </div>
              </details>
            ) : null}

            {/* ---------------------------------------------- Look */}
            <details className={styles.group}>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>How it looks</span>
                <span className={styles.groupHint}>Colour, type, width and the button</span>
              </summary>
              <div className={styles.groupBody}>
                <div className={styles.fieldGrid}>
                  <ColourInput id="email-accent" label="Accent" value={draft.accentColor} onChange={(value) => set("accentColor", value)} />
                  <ColourInput
                    id="email-button-text"
                    label="Button text"
                    value={draft.buttonTextColor}
                    onChange={(value) => set("buttonTextColor", value)}
                  />
                </div>
                <div className={styles.fieldGrid}>
                  <Choice label="Appearance" value={draft.theme} options={THEME_OPTIONS} onChange={(value) => set("theme", value)} />
                  <Choice label="Typeface" value={draft.fontFamily} options={FONT_OPTIONS} onChange={(value) => set("fontFamily", value)} />
                  <Choice label="Heading size" value={draft.headingSize} options={SIZE_OPTIONS} onChange={(value) => set("headingSize", value)} />
                  <Choice label="Body size" value={draft.bodySize} options={SIZE_OPTIONS} onChange={(value) => set("bodySize", value)} />
                  <Choice label="Spacing" value={draft.density} options={DENSITY_OPTIONS} onChange={(value) => set("density", value)} />
                  <Choice
                    label="Button style"
                    value={draft.buttonStyle}
                    options={[
                      { value: "filled", label: "Filled" },
                      { value: "outline", label: "Outline" },
                    ]}
                    onChange={(value) => set("buttonStyle", value)}
                  />
                  <Choice
                    label="Button position"
                    value={draft.buttonAlign}
                    options={[
                      { value: "left", label: "Left" },
                      { value: "center", label: "Centre" },
                    ]}
                    onChange={(value) => set("buttonAlign", value)}
                  />
                </div>
                <Range
                  id="email-width"
                  label="Width"
                  min={CONTENT_WIDTH_RANGE.min}
                  max={CONTENT_WIDTH_RANGE.max}
                  step={10}
                  value={draft.contentWidth}
                  suffix="px"
                  onChange={(value) => set("contentWidth", value)}
                />
                <Range
                  id="email-radius"
                  label="Corner radius"
                  min={CORNER_RADIUS_RANGE.min}
                  max={CORNER_RADIUS_RANGE.max}
                  step={1}
                  value={draft.cornerRadius}
                  suffix="px"
                  onChange={(value) => set("cornerRadius", value)}
                />
              </div>
            </details>

            {/* ---------------------------------------------- Header & footer */}
            <details className={styles.group}>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>Header and footer</span>
                <span className={styles.groupHint}>Logo, store name and the footer line</span>
              </summary>
              <div className={styles.groupBody}>
                <s-select
                  label="Logo"
                  value={draft.logoSource}
                  onChange={(event) =>
                    set("logoSource", (event.target as HTMLSelectElement).value as EmailTemplateContent["logoSource"])
                  }
                >
                  <s-option value="shared">The one every email shares</s-option>
                  <s-option value="custom">A different one for this email</s-option>
                </s-select>

                {draft.logoSource === "custom" ? (
                  <div className={styles.inset}>
                    <LogoPicker
                      label="For light backgrounds"
                      url={draft.logoUrl}
                      busy={busy}
                      onPick={(file) => uploadLogo(file, "light", "template")}
                      onClear={() => set("logoUrl", null)}
                    />
                    <LogoPicker
                      label="For dark backgrounds"
                      url={draft.logoDarkUrl}
                      busy={busy}
                      onPick={(file) => uploadLogo(file, "dark", "template")}
                      onClear={() => set("logoDarkUrl", null)}
                    />
                  </div>
                ) : (
                  <p className={styles.hint}>Set under “Every email” below.</p>
                )}

                <Range
                  id="email-logo-width"
                  label="Logo width"
                  min={LOGO_WIDTH_RANGE.min}
                  max={LOGO_WIDTH_RANGE.max}
                  step={2}
                  value={draft.logoWidth}
                  suffix="px"
                  onChange={(value) => set("logoWidth", value)}
                />

                <s-text-field
                  label="Name shown in the header"
                  details={`Leave it empty to use ${storeName}.`}
                  value={draft.displayName ?? ""}
                  onInput={(event) => set("displayName", (event.target as HTMLInputElement).value || null)}
                />
                <s-checkbox
                  label="Show the store name"
                  checked={draft.showStoreName}
                  onChange={(event) => set("showStoreName", (event.target as HTMLInputElement).checked)}
                />
                <s-checkbox
                  label="Show the product"
                  checked={draft.showProduct}
                  onChange={(event) => set("showProduct", (event.target as HTMLInputElement).checked)}
                />
                {/* The one Pro control on this screen, and also enforced on save by
                    sanitizeEmailTemplateContentForPlan — disabling it here is a courtesy. */}
                <s-checkbox
                  label="Remove “Powered by Imagyn Reviews”"
                  details={canUseCustomBranding ? undefined : "Removing it needs Pro."}
                  checked={!draft.showPoweredBy}
                  {...(canUseCustomBranding ? {} : { disabled: true })}
                  onChange={(event) => set("showPoweredBy", !(event.target as HTMLInputElement).checked)}
                />
              </div>
            </details>

            {/* ---------------------------------------------- Test & reuse */}
            <details className={styles.group}>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>Test and reuse</span>
                <span className={styles.groupHint}>Send yourself this draft, or copy it to another email</span>
              </summary>
              <div className={styles.groupBody}>
                <div className={styles.inlineForm}>
                  <div className={styles.grow}>
                    <s-email-field
                      label="Send this draft to"
                      placeholder="you@example.com"
                      value={testEmail}
                      onInput={(event) => setTestEmail((event.target as HTMLInputElement).value)}
                    />
                  </div>
                  <s-button
                    variant="secondary"
                    onClick={() => post(testFetcher, "send-test", { testEmail })}
                    {...(busy || errors.length > 0 || !testEmail ? { disabled: true } : {})}
                  >
                    Send test
                  </s-button>
                </div>
                <p className={styles.hint}>
                  It sends what is on screen, saved or not, through the same sender a real request uses.
                </p>

                <div className={styles.inlineForm}>
                  <div className={styles.grow}>
                    <s-select
                      label="Copy this design into"
                      value={duplicateTarget}
                      onChange={(event) => setDuplicateTarget((event.target as HTMLSelectElement).value as EmailTemplateType)}
                    >
                      {TEMPLATE_TABS.filter((tab) => tab.type !== type).map((tab) => (
                        <s-option key={tab.type} value={tab.type}>
                          {tab.label}
                        </s-option>
                      ))}
                    </s-select>
                  </div>
                  <s-button
                    variant="secondary"
                    onClick={() => post(duplicateFetcher, "duplicate", { targetType: duplicateTarget })}
                    {...(busy || errors.length > 0 ? { disabled: true } : {})}
                  >
                    Copy
                  </s-button>
                </div>
                <p className={styles.hint}>This replaces that email&apos;s current content.</p>

                <div className={styles.inlineActions}>
                  <s-button variant="secondary" tone="critical" onClick={() => restoreModal.show()} {...(busy ? { disabled: true } : {})}>
                    Restore the original email
                  </s-button>
                </div>
              </div>
            </details>

            {/* ---------------------------------------------- Shared */}
            <h2 className={styles.columnTitle}>Every email</h2>
            <p className={styles.hint}>
              These apply to the request, both reminders and the reward together, and save as soon
              as you change them.
            </p>

            <details className={styles.group}>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>Who it comes from</span>
                <span className={styles.groupHint}>{savedIdentity.displayName}</span>
              </summary>
              <div className={styles.groupBody}>
                <s-text-field
                  label="Sender name"
                  details={
                    canUseBrandedEmailSender
                      ? `Leave it empty to send as ${storeName}.`
                      : `Free plan emails are sent as ${storeName}. Pro lets you use a brand name instead.`
                  }
                  placeholder={storeName}
                  maxLength={MAX_SENDER_NAME_LENGTH}
                  value={senderName}
                  {...(canUseBrandedEmailSender ? {} : { disabled: true })}
                  {...(senderError ? { error: senderError } : {})}
                  onInput={(event) => setSenderName((event.target as HTMLInputElement).value)}
                />
                {canUseBrandedEmailSender ? (
                  <div className={styles.inlineActions}>
                    <s-button
                      variant="secondary"
                      onClick={() => post(senderFetcher, "save-sender-identity", { emailSenderName: senderName })}
                      {...(senderFetcher.state !== "idle" || !senderDirty ? { disabled: true } : {})}
                    >
                      Save sender name
                    </s-button>
                  </div>
                ) : null}

                {/* Stated plainly. A merchant expecting their own address here should find out
                    now, not after a deliverability problem. */}
                <dl className={styles.facts}>
                  <dt>Sent from</dt>
                  <dd>
                    {savedIdentity.fromAddressConfigured
                      ? `${savedIdentity.fromAddress} — a verified sending domain${
                          savedIdentity.fromAddressIsMerchantScoped ? ", with an address unique to your store" : ""
                        }.`
                      : "No verified sending address is set up, so review emails cannot be sent yet."}
                  </dd>
                  <dt>Replies go to</dt>
                  <dd>
                    {savedIdentity.replyTo
                      ? `${savedIdentity.replyTo}${savedIdentity.replyToSource === "platform" ? " — a shared inbox, until you set your own above." : ""}`
                      : "Not set."}
                  </dd>
                </dl>
                <p className={styles.hint}>
                  Sending from your own domain would need that domain verified first, which this app
                  does not support yet. Replies are how customers reach your own inbox.
                </p>
              </div>
            </details>

            <details className={styles.group}>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>The shared logo</span>
                <span className={styles.groupHint}>Used by every email set to the shared logo</span>
              </summary>
              <div className={styles.groupBody}>
                <LogoPicker
                  label="For light backgrounds"
                  url={sharedLogos.emailLogoUrl}
                  busy={busy || brandingFetcher.state !== "idle"}
                  onPick={(file) => uploadLogo(file, "light", "shared")}
                  onClear={() => persistSharedLogos({ ...sharedLogos, emailLogoUrl: null })}
                />
                <LogoPicker
                  label="For dark backgrounds"
                  url={sharedLogos.emailLogoDarkUrl}
                  busy={busy || brandingFetcher.state !== "idle"}
                  onPick={(file) => uploadLogo(file, "dark", "shared")}
                  onClear={() => persistSharedLogos({ ...sharedLogos, emailLogoDarkUrl: null })}
                />
                <p className={styles.hint}>
                  JPEG, PNG, WebP or SVG, under 1MB. An SVG is converted to PNG, because most inboxes
                  cannot show SVG.
                  {sharedBranding.shopBrandLogoUrl && !sharedLogos.emailLogoUrl
                    ? " Until you add one, your logo from Shopify's brand settings is used."
                    : ""}
                </p>
              </div>
            </details>
          </div>

          {/* ---------------------------------------------- Preview */}
          <div className={styles.preview}>
            <h2 className={styles.columnTitle}>Preview</h2>
            <div className={styles.previewBar}>
              <div className={styles.toggle} role="group" aria-label="Preview width">
                {(["desktop", "mobile"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={previewWidth === option ? styles.toggleActive : styles.toggleOption}
                    aria-pressed={previewWidth === option}
                    onClick={() => setPreviewWidth(option)}
                  >
                    {option === "desktop" ? "Desktop" : "Phone"}
                  </button>
                ))}
              </div>
              <div className={styles.toggle} role="group" aria-label="Preview appearance">
                {THEME_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={previewTheme === option.value ? styles.toggleActive : styles.toggleOption}
                    aria-pressed={previewTheme === option.value}
                    onClick={() => setPreviewTheme(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.previewStage} data-width={previewWidth}>
              {errors.length > 0 ? (
                // The legacy pane said "fix the 2 issues listed above" and listed nothing.
                <div className={styles.previewPaused} role="status">
                  <p className={styles.previewPausedTitle}>The preview is paused until these are fixed</p>
                  <ul className={styles.errorList}>
                    {errors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                </div>
              ) : previewHtml ? (
                // sandbox="" — an opaque origin with scripts, forms and navigation all off. The
                // HTML is already sanitised server-side; this is the second layer, so even a
                // sanitiser bypass cannot reach the merchant's admin session.
                <iframe title="Email preview" srcDoc={previewHtml} className={styles.previewFrame} sandbox="" />
              ) : (
                <div className={styles.previewLoading} aria-hidden="true" />
              )}
            </div>
            <p className={styles.hint}>
              The server&apos;s own render of this draft, with sample details from {storeName}
              {previewTheme !== draft.theme ? ` — shown in ${previewTheme}; the saved appearance stays ${draft.theme}` : ""}.
            </p>
          </div>
        </div>
      </s-section>

      <s-modal id={RESTORE_MODAL} heading="Restore the original email?">
        <s-paragraph>
          This replaces {TEMPLATE_TABS.find((tab) => tab.type === type)?.label ?? "this email"} with the
          email the app shipped with, straight away. The other emails, the sender and the shared logo
          are unchanged.
        </s-paragraph>
        <div className={styles.modalActions}>
          <s-button variant="secondary" onClick={() => restoreModal.hide()}>
            Keep mine
          </s-button>
          <s-button
            variant="primary"
            tone="critical"
            {...(resetFetcher.state !== "idle" ? { disabled: true } : {})}
            onClick={() => post(resetFetcher, "reset")}
          >
            Restore it
          </s-button>
        </div>
      </s-modal>
    </s-page>
  );
}

/* ------------------------------------------------------------------ small parts */

/** A realistic inbox row, so the merchant sees sender, subject and snippet together. */
function InboxRow({ logo, sender, subject, snippet }: { logo: string | null; sender: string; subject: string; snippet: string }) {
  return (
    <div className={styles.inbox} aria-label="How it appears in an inbox">
      {logo ? (
        <img className={styles.inboxAvatar} src={logo} alt="" />
      ) : (
        <span className={styles.inboxAvatar} aria-hidden="true">
          {sender.trim().charAt(0).toUpperCase() || "S"}
        </span>
      )}
      <span className={styles.inboxBody}>
        <span className={styles.inboxSender}>{sender}</span>
        <span className={styles.inboxSubject}>{subject.replace(/\{\{\s*store_name\s*\}\}/g, sender) || "(no subject)"}</span>
        <span className={styles.inboxSnippet}>{snippet || subject}</span>
      </span>
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <s-select label={label} value={value} onChange={(event) => onChange((event.target as HTMLSelectElement).value as T)}>
      {options.map((option) => (
        <s-option key={option.value} value={option.value}>
          {option.label}
        </s-option>
      ))}
    </s-select>
  );
}

function ColourInput({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className={styles.colourRow} htmlFor={id}>
      <span className={styles.controlLabel}>{label}</span>
      <span className={styles.colourControl}>
        <input id={id} type="color" className={styles.colourInput} value={value} onChange={(event) => onChange(event.target.value)} />
        <code className={styles.colourValue}>{value}</code>
      </span>
    </label>
  );
}

function Range({
  id,
  label,
  min,
  max,
  step,
  value,
  suffix,
  onChange,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className={styles.rangeRow} htmlFor={id}>
      <span className={styles.controlLabel}>{label}</span>
      <span className={styles.rangeControl}>
        <input
          id={id}
          type="range"
          className={styles.rangeInput}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <output className={styles.rangeValue} htmlFor={id}>
          {value}
          {suffix}
        </output>
      </span>
    </label>
  );
}

function LogoPicker({
  label,
  url,
  busy,
  onPick,
  onClear,
}: {
  label: string;
  url: string | null;
  busy: boolean;
  onPick: (file: File) => void;
  onClear: () => void;
}) {
  return (
    <div className={styles.logoRow}>
      {url ? <img className={styles.logoThumb} src={url} alt={`${label} logo`} /> : <span className={styles.logoEmpty}>None</span>}
      <span className={styles.logoLabel}>{label}</span>
      <label className={styles.uploadButton}>
        {url ? "Replace" : "Upload"}
        <span className={styles.visuallyHidden}> {label.toLowerCase()} logo</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/svg+xml"
          className={styles.hiddenInput}
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onPick(file);
          }}
        />
      </label>
      {url ? (
        <s-button variant="secondary" onClick={onClear} {...(busy ? { disabled: true } : {})}>
          Remove
        </s-button>
      ) : null}
    </div>
  );
}
