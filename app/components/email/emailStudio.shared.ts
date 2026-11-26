// Email Studio's pure helpers, shared by both renderings.
//
// Moved out of app/routes/app.email-studio.tsx when the screen was rebuilt behind the redesign
// flag. Both screens need the same validation, the same 31-field form, the same SVG
// rasterizer and the same option lists — and the validation in particular is also what the
// action runs, so two copies of it would be two definitions of a valid email. Nothing here
// touches the server: the route imports it for the action, the screens for the browser.
import {
  findUnknownVariables,
  validateEmailStarsPrompt,
  type EmailDensity,
  type EmailFontFamily,
  type EmailTemplateContent,
  type EmailTemplateType,
  type EmailTextSize,
  type EmailTheme,
} from "../../services/email.shared";
import { SVG_MIME_TYPE } from "../../services/logoUpload.shared";

export const TEMPLATE_TABS: Array<{ type: EmailTemplateType; label: string }> = [
  { type: "review_request", label: "Review Request" },
  { type: "reminder_1", label: "Reminder #1" },
  { type: "reminder_final", label: "Final Reminder" },
  { type: "reward", label: "Review Reward" },
];
export const isReminderType = (type: EmailTemplateType) => type === "reminder_1" || type === "reminder_final";

export type LogoSlot = "light" | "dark";

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns every problem at once rather than the first, so a merchant fixes one round of
 *  errors instead of rediscovering them one save at a time. */
export const validateContent = (content: EmailTemplateContent, type: EmailTemplateType): string[] => {
  const errors: string[] = [];

  if (!content.subject) errors.push("Subject can't be empty.");

  if (content.customHtmlEnabled) {
    if (!content.customHtml.trim()) errors.push("Custom HTML can't be empty while HTML mode is on.");
  } else {
    if (!content.heading) errors.push("Heading can't be empty.");
    if (!content.bodyText.trim()) errors.push("Email content can't be empty.");
  }

  if (!content.buttonText) errors.push("The review button needs text.");

  // Only when the row is actually on: a merchant who switched the star row off should not be
  // blocked from saving by copy nobody will ever see.
  const starsEnabled = content.sections.some((section) => section.id === "stars" && section.enabled);
  if (starsEnabled) {
    if (!content.starsPrompt.trim()) errors.push("The star rating row needs a line of text above it.");
    // Review gating is the app's liability, not the merchant's — see validateEmailStarsPrompt.
    const gating = validateEmailStarsPrompt(content.starsPrompt);
    if (gating) errors.push(gating);
  }
  if (content.replyToEmail && !EMAIL_PATTERN.test(content.replyToEmail)) {
    errors.push("Reply-to must be a valid email address.");
  }

  // An unrecognized {{token}} is rendered literally rather than dropped (see
  // renderTemplateVariables), so catching it here is what stops "{{frist_name}}" reaching a
  // real customer's inbox.
  const unknown = new Set<string>();
  for (const field of [
    content.subject,
    content.previewText,
    content.heading,
    content.bodyText,
    content.closingText,
    content.starsPrompt,
    content.customHtml,
  ]) {
    for (const token of findUnknownVariables(field, type)) unknown.add(token);
  }
  if (unknown.size > 0) {
    errors.push(
      `Unknown variable${unknown.size > 1 ? "s" : ""}: ${[...unknown].join(", ")}. Use the Insert variable buttons.`,
    );
  }

  return errors;
};

export const THEME_OPTIONS: Array<{ value: EmailTheme; label: string }> = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export const FONT_OPTIONS: Array<{ value: EmailFontFamily; label: string }> = [
  { value: "sans", label: "Sans (Helvetica)" },
  { value: "serif", label: "Serif (Georgia)" },
  { value: "mono", label: "Mono" },
];

export const SIZE_OPTIONS: Array<{ value: EmailTextSize; label: string }> = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

export const DENSITY_OPTIONS: Array<{ value: EmailDensity; label: string }> = [
  { value: "compact", label: "Compact" },
  { value: "normal", label: "Normal" },
  { value: "relaxed", label: "Relaxed" },
];

/**
 * Rasterizes a sanitized SVG to a PNG blob in the browser.
 *
 * Email clients do not render SVG, so a PNG is the only logo an inbox will reliably show —
 * this is the "fallback" half of SVG support, not an optimization. Done client-side because
 * the browser already has a renderer; adding a native rasterizer (sharp/resvg) to the server
 * for one small image would be a heavy dependency on every deploy.
 *
 * Safe despite handling merchant input: the SVG has already been validated and sanitized
 * server-side, and scripts inside an SVG loaded through <img> do not execute in any browser.
 * Rendered at 3x the display width so the logo stays sharp on retina displays.
 */
export async function rasterizeSvgToPng(svgMarkup: string, displayWidth: number): Promise<Blob> {
  const blob = new Blob([svgMarkup], { type: SVG_MIME_TYPE });
  const url = URL.createObjectURL(blob);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("The SVG could not be rendered."));
      element.src = url;
    });

    const scale = 3;
    const naturalWidth = image.naturalWidth || displayWidth;
    const naturalHeight = image.naturalHeight || displayWidth;
    const targetWidth = displayWidth * scale;
    const targetHeight = Math.round((naturalHeight / naturalWidth) * targetWidth);

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("The SVG could not be rendered.");
    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("The SVG could not be converted to PNG."))),
        "image/png",
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}


/**
 * The draft as the action reads it: thirty-one named fields plus the template type.
 *
 * One definition, because the action's readContentFromForm reads exactly these names and a
 * screen that posted one differently would save a blank field without any error.
 * redesignDispatch.test.ts compares what each screen submits; this is what keeps them equal.
 */
export function contentToFormData(
  type: EmailTemplateType,
  draft: EmailTemplateContent,
  extra: Record<string, string> = {},
): FormData {
  const formData = new FormData();
  formData.set("type", type);
  formData.set("subject", draft.subject);
  formData.set("previewText", draft.previewText);
  formData.set("heading", draft.heading);
  formData.set("bodyText", draft.bodyText);
  formData.set("closingText", draft.closingText);
  formData.set("buttonText", draft.buttonText);
  formData.set("starsPrompt", draft.starsPrompt);
  formData.set("accentColor", draft.accentColor);
  formData.set("buttonTextColor", draft.buttonTextColor);
  formData.set("theme", draft.theme);
  formData.set("fontFamily", draft.fontFamily);
  formData.set("headingSize", draft.headingSize);
  formData.set("bodySize", draft.bodySize);
  formData.set("density", draft.density);
  formData.set("contentWidth", String(draft.contentWidth));
  formData.set("cornerRadius", String(draft.cornerRadius));
  formData.set("buttonStyle", draft.buttonStyle);
  formData.set("buttonAlign", draft.buttonAlign);
  formData.set("logoUrl", draft.logoUrl ?? "");
  formData.set("logoDarkUrl", draft.logoDarkUrl ?? "");
  formData.set("logoSource", draft.logoSource);
  formData.set("logoWidth", String(draft.logoWidth));
  formData.set("displayName", draft.displayName ?? "");
  formData.set("showStoreName", String(draft.showStoreName));
  formData.set("showProduct", String(draft.showProduct));
  formData.set("showPoweredBy", String(draft.showPoweredBy));
  formData.set("replyToEmail", draft.replyToEmail ?? "");
  formData.set("sections", JSON.stringify(draft.sections));
  formData.set("customHtmlEnabled", String(draft.customHtmlEnabled));
  formData.set("customHtml", draft.customHtml);
  for (const [key, value] of Object.entries(extra)) formData.set(key, value);
  return formData;
}
