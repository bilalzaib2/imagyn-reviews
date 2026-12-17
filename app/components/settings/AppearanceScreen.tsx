// Brand & appearance, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. Fifteen sections under nine group labels, each a card with a title and a description,
//     for sixteen values. Five sections now, in the order a merchant decides things: start from
//     a look, then colour, then type and shape, then how reviews sit in a list, then the logo.
//     Pro capabilities come after, together, under one statement of what Pro adds.
//  2. The Free-plan prompt for Brand Match promised to "pull your primary colour and logo
//     straight from Shopify's own Brand settings". The action's own comment says no such API
//     exists — it reads the store's own saved Imagyn brand. A Free merchant was being sold a
//     feature that does not exist. The Pro statement now describes what Pro actually does.
//  3. "Soon" and "Coming to Pro" tags on things that do not exist — custom fonts, star shape,
//     media treatments, unavailable presets — are gone. A roadmap is not a control.
//  4. The preview's scope switch, the device switch and the frame are the shared PreviewFrame
//     now, so this screen and the carousel editor preview the same way.
//
// WHAT DID NOT CHANGE
//
// Nine intents — applyBrandEverywhere, upload-logo, reset, createTheme, setActiveTheme,
// aiSuggestBrand, applyEmailBranding, saveOverride, resetOverride — with the same field names
// and the same JSON-encoded `tokens`. The preview is still appearance-preview.tsx running the
// storefront's own imagyn-appearance.js. Surface overrides still post a partial, so every
// category they do not set keeps inheriting the global brand. Every Pro gate is still enforced
// in the action; hiding a control here is presentation only.
import { useEffect, useMemo, useState } from "react";
import { useFetcher, useLoaderData, useLocation, useRevalidator } from "react-router";

import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { PreviewFrame } from "../ui/PreviewFrame";
import { toDisplayHex } from "../ui/ColorField";
import { showToast } from "../ui/toast";
import { useOverlay } from "../ui/useOverlay";
import { appearancePresets } from "../../services/appearance.presets";
import { appearanceThemes } from "../../services/appearance.themes";
import {
  SURFACE_KEYS,
  SURFACE_LABELS,
  checkAppearanceContrast,
  mergeAppearanceTokens,
  type AppearancePreset,
  type AppearanceTokens,
  type SurfaceKey,
} from "../../services/appearance.shared";
import type { AppearanceRecord } from "../../services/appearance.server";
import type { BrandSuggestion } from "../../services/brandSuggestion.server";
import styles from "../../styles/app.appearance.next.module.css";
import { appContextSearch } from "../ui/appContextSearch";

const RESET_MODAL = "appearance-reset-modal";

/** Exactly what app/routes/app.appearance.tsx's loader returns. */
export interface AppearanceScreenData {
  tokens: AppearanceTokens;
  preset: AppearancePreset;
  canUseBrandStudio: boolean;
  savedThemes: AppearanceRecord[];
  surfaceOverrides: Partial<Record<SurfaceKey, Partial<AppearanceTokens>>>;
  poweredBy: { showing: boolean; canHide: boolean; lockedOn: boolean };
}

type AppearanceActionData =
  | { ok: true; intent: "save" }
  | { ok: true; intent: "reset"; tokens: AppearanceTokens; preset: AppearancePreset }
  | { ok: true; intent: "createTheme" }
  | { ok: true; intent: "setActiveTheme"; tokens: AppearanceTokens; preset: AppearancePreset }
  | { ok: true; intent: "aiSuggestBrand"; suggestion: BrandSuggestion }
  | { ok: true; intent: "applyEmailBranding" }
  | { ok: true; intent: "applyBrandEverywhere"; emailApplied: boolean }
  | { ok: true; intent: "saveOverride"; surfaceKey: SurfaceKey; tokens: Partial<AppearanceTokens> }
  | { ok: true; intent: "resetOverride"; surfaceKey: SurfaceKey }
  | { ok: true; intent: "upload-logo"; url: string }
  | { ok: true; intent: "setPoweredBy"; showing: boolean }
  | { ok: false; intent: string; error: string };

type PendingReset = { scope: "global" } | { scope: "surface"; surfaceKey: SurfaceKey };

export function AppearanceScreen() {
  const {
    tokens: loadedTokens,
    preset: loadedPreset,
    canUseBrandStudio,
    savedThemes,
    surfaceOverrides,
    poweredBy,
  } = useLoaderData() as AppearanceScreenData;
  const location = useLocation();
  const revalidator = useRevalidator();

  const brandFetcher = useFetcher<AppearanceActionData>();
  const logoFetcher = useFetcher<AppearanceActionData>();
  const themeFetcher = useFetcher<AppearanceActionData>();
  const aiFetcher = useFetcher<AppearanceActionData>();
  const emailFetcher = useFetcher<AppearanceActionData>();
  const overrideFetcher = useFetcher<AppearanceActionData>();
  const poweredByFetcher = useFetcher<AppearanceActionData>();

  const [draft, setDraft] = useState<AppearanceTokens>(loadedTokens);
  const [baseline, setBaseline] = useState<AppearanceTokens>(loadedTokens);
  const [preset, setPreset] = useState<AppearancePreset>(loadedPreset);
  const [newThemeName, setNewThemeName] = useState("");
  const [suggestion, setSuggestion] = useState<BrandSuggestion | null>(null);

  // Only ever changed by a real saveOverride/resetOverride response, never optimistically:
  // "does this surface have its own look" is exactly the fact a merchant needs to trust.
  const [overrides, setOverrides] = useState(surfaceOverrides);
  const [surface, setSurface] = useState<SurfaceKey>(SURFACE_KEYS[0]);
  const [overrideDraft, setOverrideDraft] = useState<Partial<AppearanceTokens>>(surfaceOverrides[SURFACE_KEYS[0]] ?? {});
  const [scope, setScope] = useState<"global" | SurfaceKey>("global");

  const [pendingReset, setPendingReset] = useState<PendingReset | null>(null);
  const resetModal = useOverlay(RESET_MODAL);

  const applying = brandFetcher.state !== "idle";
  const uploading = logoFetcher.state !== "idle";
  const themeBusy = themeFetcher.state !== "idle";
  const suggesting = aiFetcher.state !== "idle";
  const syncingEmail = emailFetcher.state !== "idle";
  const overrideBusy = overrideFetcher.state !== "idle";

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(baseline), [draft, baseline]);
  const hasSavedOverride = surface in overrides;
  const overrideResolved = useMemo(() => mergeAppearanceTokens(overrideDraft, draft), [overrideDraft, draft]);

  // What the preview is showing: the global brand across every surface, or one surface as it
  // would really render — its override resolved over the global brand. Sending the global draft
  // for a surface scope is what made the old preview untrustworthy: a merchant could change a
  // surface's accent and watch nothing happen.
  const previewTokens = scope === "global" ? draft : overrideResolved;
  const contrastWarnings = useMemo(() => checkAppearanceContrast(previewTokens), [previewTokens]);

  const previewMessage = useMemo(
    () => ({ source: "imagyn-appearance-draft", tokens: previewTokens, scope }),
    [previewTokens, scope],
  );

  const brandError = brandFetcher.data && !brandFetcher.data.ok ? brandFetcher.data.error : null;
  const logoError = logoFetcher.data && !logoFetcher.data.ok ? logoFetcher.data.error : null;
  const aiError = aiFetcher.data && !aiFetcher.data.ok ? aiFetcher.data.error : null;

  /* ------------------------------------------------------------------ results */

  useEffect(() => {
    const data = brandFetcher.data;
    if (!data?.ok) return;

    if (data.intent === "applyBrandEverywhere") {
      setBaseline(draft);
      showToast(
        data.emailApplied
          ? "Applied to every widget and page, and to your email templates."
          : "Applied to every widget and page.",
      );
    } else if (data.intent === "reset") {
      setDraft(data.tokens);
      setBaseline(data.tokens);
      setPreset(data.preset);
      resetModal.hide();
      setPendingReset(null);
      showToast("Back to the default look.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandFetcher.data]);

  // An upload writes the URL into the draft, so the preview shows it and the save bar opens.
  // It is not saved until the merchant applies — "I picked a file" stays distinct from "I
  // committed to it", the same as Email Studio's upload.
  useEffect(() => {
    if (logoFetcher.state !== "idle") return;
    const data = logoFetcher.data;
    if (data?.ok && data.intent === "upload-logo") update("images", { logoUrl: data.url });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logoFetcher.state, logoFetcher.data]);

  useEffect(() => {
    const data = themeFetcher.data;
    if (!data) return;
    if (!data.ok) {
      showToast(data.error, { isError: true });
      return;
    }

    if (data.intent === "createTheme") {
      setNewThemeName("");
      showToast("Theme saved.");
      revalidator.revalidate();
    } else if (data.intent === "setActiveTheme") {
      setDraft(data.tokens);
      setBaseline(data.tokens);
      setPreset(data.preset);
      showToast("Theme switched on.");
      revalidator.revalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeFetcher.data]);

  useEffect(() => {
    const data = aiFetcher.data;
    if (data?.ok && data.intent === "aiSuggestBrand") setSuggestion(data.suggestion);
  }, [aiFetcher.data]);

  useEffect(() => {
    const data = emailFetcher.data;
    if (!data) return;
    if (data.ok) showToast("Your saved accent colour and logo are now in all three email templates.");
    else showToast(data.error, { isError: true });
  }, [emailFetcher.data]);

  useEffect(() => {
    const data = overrideFetcher.data;
    if (!data) return;
    if (!data.ok) {
      showToast(data.error, { isError: true });
      return;
    }

    if (data.intent === "saveOverride") {
      setOverrides((current) => ({ ...current, [data.surfaceKey]: data.tokens }));
      showToast(`${SURFACE_LABELS[data.surfaceKey]} now has its own look.`);
    } else if (data.intent === "resetOverride") {
      setOverrides((current) => {
        const next = { ...current };
        delete next[data.surfaceKey];
        return next;
      });
      setOverrideDraft({});
      resetModal.hide();
      setPendingReset(null);
      showToast(`${SURFACE_LABELS[data.surfaceKey]} follows your brand again.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrideFetcher.data]);

  /* ------------------------------------------------------------------ edits */

  const update = <C extends keyof AppearanceTokens>(category: C, patch: Partial<AppearanceTokens[C]>) => {
    setPreset("custom");
    // A global edit is only fully visible across every surface.
    setScope("global");
    setDraft((current) => ({ ...current, [category]: { ...current[category], ...patch } }));
  };

  const updateOverride = <C extends keyof AppearanceTokens>(category: C, patch: Partial<AppearanceTokens[C]>) => {
    setScope(surface);
    setOverrideDraft((current) => ({
      ...current,
      [category]: { ...(current[category] as AppearanceTokens[C] | undefined), ...patch },
    }));
  };

  const isOverridden = <C extends keyof AppearanceTokens>(category: C, field: keyof AppearanceTokens[C]) =>
    (overrideDraft[category] as AppearanceTokens[C] | undefined)?.[field] !== undefined;

  // A look merges over the CURRENT draft, never the defaults. A widget style preset carries no
  // colours, so applying one never overwrites the merchant's accent; a theme carries a palette.
  const applyLook = (id: AppearancePreset, tokens: Partial<AppearanceTokens> | null) => {
    setPreset(id);
    setScope("global");
    if (tokens) setDraft((current) => mergeAppearanceTokens(tokens, current));
  };

  const chooseSurface = (next: SurfaceKey) => {
    setSurface(next);
    setScope(next);
    // Always THAT surface's saved override, never a draft carried over from the last one.
    setOverrideDraft(overrides[next] ?? {});
  };

  /* ------------------------------------------------------------------ posts */

  const applyEverywhere = () => {
    const formData = new FormData();
    formData.append("_intent", "applyBrandEverywhere");
    formData.append("tokens", JSON.stringify(draft));
    formData.append("preset", preset);
    brandFetcher.submit(formData, { method: "post" });
  };

  const uploadLogo = (file: File) => {
    const formData = new FormData();
    formData.set("_intent", "upload-logo");
    formData.set("logo", file);
    // Multipart, or the File does not survive the request.
    logoFetcher.submit(formData, { method: "post", encType: "multipart/form-data" });
  };

  const createTheme = () => {
    const formData = new FormData();
    formData.append("_intent", "createTheme");
    formData.append("name", newThemeName.trim());
    formData.append("tokens", JSON.stringify(draft));
    themeFetcher.submit(formData, { method: "post" });
  };

  const setActiveTheme = (themeId: string) => {
    const formData = new FormData();
    formData.append("_intent", "setActiveTheme");
    formData.append("themeId", themeId);
    themeFetcher.submit(formData, { method: "post" });
  };

  const requestSuggestion = () => {
    const formData = new FormData();
    formData.append("_intent", "aiSuggestBrand");
    aiFetcher.submit(formData, { method: "post" });
  };

  // Local only, like the rest of the draft — the merchant still applies.
  const useSuggestion = () => {
    if (!suggestion) return;
    setPreset("custom");
    setScope("global");
    setDraft((current) => ({
      ...current,
      colors: { ...current.colors, starColor: suggestion.starColor },
      typography: {
        ...current.typography,
        scale: suggestion.typography.scale,
        letterSpacing: suggestion.typography.letterSpacing,
      },
    }));
  };

  const syncEmail = () => {
    const formData = new FormData();
    formData.append("_intent", "applyEmailBranding");
    emailFetcher.submit(formData, { method: "post" });
  };

  const saveOverride = () => {
    const formData = new FormData();
    formData.append("_intent", "saveOverride");
    formData.append("surfaceKey", surface);
    formData.append("tokens", JSON.stringify(overrideDraft));
    overrideFetcher.submit(formData, { method: "post" });
  };

  const requestReset = (next: PendingReset) => {
    setPendingReset(next);
    resetModal.show();
  };

  const confirmReset = () => {
    if (!pendingReset) return;
    const formData = new FormData();
    if (pendingReset.scope === "global") {
      formData.append("_intent", "reset");
      brandFetcher.submit(formData, { method: "post" });
    } else {
      formData.append("_intent", "resetOverride");
      formData.append("surfaceKey", pendingReset.surfaceKey);
      overrideFetcher.submit(formData, { method: "post" });
    }
  };

  const widgetStyles = appearancePresets.filter((definition) => definition.available && definition.tokens);
  const boxed = draft.reviewCards.separator === "boxed";

  return (
    <s-page heading="Brand & appearance" inlineSize="large">
      <ContextualSaveBar
        id="brand-save-bar"
        open={dirty}
        saving={applying}
        saveLabel="Apply everywhere"
        onSave={applyEverywhere}
        onDiscard={() => setDraft(baseline)}
      />

      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageHead}>
        <s-paragraph color="subdued">
          Set your look once. Every review widget, block and page follows it, unless you give one
          its own look further down. Nothing changes on your storefront until you apply.
        </s-paragraph>
        <div className={styles.pageActions}>
          <s-button variant="primary" onClick={applyEverywhere} {...(!dirty || applying ? { disabled: true } : {})}>
            {applying ? "Applying…" : "Apply everywhere"}
          </s-button>
          <s-button
            variant="secondary"
            onClick={() => setDraft(baseline)}
            {...(!dirty || applying ? { disabled: true } : {})}
          >
            Discard
          </s-button>
        </div>
      </div>

      {brandError ? (
        <s-section>
          <s-banner tone="critical" heading="That could not be applied">
            <s-paragraph>{brandError}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      <s-section>
        <div className={styles.layout}>
          <div className={styles.controls}>
            {/* ---------------------------------------------- 1. A look */}
            <section className={styles.block} aria-labelledby="brand-look">
              <h2 id="brand-look" className={styles.blockTitle}>Start from a look</h2>

              <h3 className={styles.subTitle}>Themes</h3>
              <p className={styles.subNote}>Colours, corners, spacing and buttons together. Your logo is kept.</p>
              <div className={styles.lookGrid}>
                {appearanceThemes.map((theme) => (
                  <LookButton
                    key={theme.id}
                    label={theme.label}
                    description={theme.description}
                    selected={preset === theme.id}
                    swatch={toDisplayHex(theme.tokens.colors?.starColor ?? draft.colors.starColor)}
                    onSelect={() => applyLook(theme.id, theme.tokens)}
                  />
                ))}
              </div>

              <h3 className={styles.subTitle}>Widget styles</h3>
              <p className={styles.subNote}>Shape and spacing only. Your colours stay as they are.</p>
              <div className={styles.lookGrid}>
                {widgetStyles.map((definition) => (
                  <LookButton
                    key={definition.id}
                    label={definition.label}
                    description={definition.description}
                    selected={preset === definition.id}
                    onSelect={() => applyLook(definition.id, definition.tokens)}
                  />
                ))}
              </div>
            </section>

            {/* ---------------------------------------------- 2. Colour */}
            <section className={styles.block} aria-labelledby="brand-colour">
              <h2 id="brand-colour" className={styles.blockTitle}>Colour</h2>
              <div className={styles.fieldGrid}>
                <ColourField
                  id="brand-star"
                  label="Accent — your stars"
                  value={draft.colors.starColor}
                  onChange={(value) => update("colors", { starColor: value })}
                />
                <ColourField
                  id="brand-star-empty"
                  label="Empty stars"
                  value={draft.colors.starEmptyColor}
                  onChange={(value) => update("colors", { starEmptyColor: value })}
                />
              </div>

              {/* null means "inherit the theme's own text colour", which is the default and
                  usually right. A switch says that; a blank text field did not. */}
              <s-checkbox
                label="Use my theme's text colour"
                checked={draft.colors.textColor === null}
                onChange={(event) =>
                  update("colors", {
                    textColor: (event.target as HTMLInputElement).checked ? null : "#1e1f1c",
                  })
                }
              />
              {draft.colors.textColor !== null ? (
                <ColourField
                  id="brand-text"
                  label="Text colour"
                  value={draft.colors.textColor}
                  onChange={(value) => update("colors", { textColor: value })}
                />
              ) : null}
            </section>

            {/* ---------------------------------------------- 3. Type and shape */}
            <section className={styles.block} aria-labelledby="brand-shape">
              <h2 id="brand-shape" className={styles.blockTitle}>Type and shape</h2>
              <RangeField
                id="brand-scale"
                label="Text size"
                min={0.9}
                max={1.15}
                step={0.01}
                value={draft.typography.scale}
                display={`${Math.round(draft.typography.scale * 100)}%`}
                onChange={(value) => update("typography", { scale: value })}
              />
              <RangeField
                id="brand-radius"
                label="Corner radius"
                min={0}
                max={24}
                step={1}
                value={draft.corners.radius}
                display={`${draft.corners.radius}px`}
                onChange={(value) => update("corners", { radius: value })}
              />
              <div className={styles.fieldGrid}>
                <s-select
                  label="Letter spacing"
                  value={draft.typography.letterSpacing}
                  onChange={(event) =>
                    update("typography", {
                      letterSpacing: (event.target as HTMLSelectElement).value as "tight" | "normal",
                    })
                  }
                >
                  <s-option value="tight">Tight</s-option>
                  <s-option value="normal">Normal</s-option>
                </s-select>
                <s-select
                  label="Buttons"
                  value={draft.buttons.style}
                  onChange={(event) =>
                    update("buttons", {
                      style: (event.target as HTMLSelectElement).value as "solid" | "outline" | "ghost",
                    })
                  }
                >
                  <s-option value="solid">Filled</s-option>
                  <s-option value="outline">Outline</s-option>
                  <s-option value="ghost">Ghost</s-option>
                </s-select>
              </div>
            </section>

            {/* ---------------------------------------------- 4. Reviews in a list */}
            <section className={styles.block} aria-labelledby="brand-list">
              <h2 id="brand-list" className={styles.blockTitle}>Reviews in a list</h2>
              <div className={styles.fieldGrid}>
                <s-select
                  label="How reviews are separated"
                  value={draft.reviewCards.separator}
                  onChange={(event) =>
                    update("reviewCards", {
                      separator: (event.target as HTMLSelectElement).value as "border" | "spacing" | "boxed",
                    })
                  }
                >
                  <s-option value="border">A thin line</s-option>
                  <s-option value="spacing">Space alone</s-option>
                  <s-option value="boxed">Each in its own box</s-option>
                </s-select>
                <s-select
                  label="Spacing"
                  value={draft.spacing.density}
                  onChange={(event) =>
                    update("spacing", {
                      density: (event.target as HTMLSelectElement).value as "compact" | "balanced" | "spacious",
                    })
                  }
                >
                  <s-option value="compact">Compact</s-option>
                  <s-option value="balanced">Balanced</s-option>
                  <s-option value="spacious">Spacious</s-option>
                </s-select>
              </div>

              {/* Only a boxed card has a background, border and shadow to set. */}
              {boxed ? (
                <div className={styles.inset}>
                  <div className={styles.fieldGrid}>
                    <ColourField
                      id="brand-surface"
                      label="Box background"
                      value={draft.colors.surfaceColor}
                      onChange={(value) => update("colors", { surfaceColor: value })}
                    />
                    <ColourField
                      id="brand-border"
                      label="Box border"
                      value={draft.colors.borderColor}
                      onChange={(value) => update("colors", { borderColor: value })}
                    />
                  </div>
                  <RangeField
                    id="brand-border-width"
                    label="Border width"
                    min={0}
                    max={2}
                    step={1}
                    value={draft.borders.width}
                    display={`${draft.borders.width}px`}
                    onChange={(value) => update("borders", { width: value })}
                  />
                  <s-select
                    label="Shadow"
                    value={draft.cards.shadowIntensity}
                    onChange={(event) =>
                      update("cards", {
                        shadowIntensity: (event.target as HTMLSelectElement).value as "none" | "subtle" | "medium",
                      })
                    }
                  >
                    <s-option value="none">None</s-option>
                    <s-option value="subtle">Subtle</s-option>
                    <s-option value="medium">Medium</s-option>
                  </s-select>
                </div>
              ) : null}
            </section>

            {/* ---------------------------------------------- 5. Logo */}
            <section className={styles.block} aria-labelledby="brand-logo">
              <h2 id="brand-logo" className={styles.blockTitle}>Logo</h2>
              <p className={styles.subNote}>A small mark above your ratings summary. JPEG, PNG or WebP, under 1MB.</p>

              <div className={styles.logoRow}>
                {draft.images.logoUrl ? (
                  <img className={styles.logoThumb} src={draft.images.logoUrl} alt="Your current logo" />
                ) : (
                  <span className={styles.logoEmpty}>No logo</span>
                )}
                {/* Upload first, paste second: asking for a URL means asking a merchant to host
                    an image somewhere and find its address, which is why this sat empty. */}
                <label className={styles.uploadButton}>
                  {uploading ? "Uploading…" : draft.images.logoUrl ? "Replace" : "Upload a logo"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className={styles.hiddenInput}
                    disabled={uploading}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      // Cleared, so choosing the same file twice still fires.
                      event.target.value = "";
                      if (file) uploadLogo(file);
                    }}
                  />
                </label>
                {draft.images.logoUrl ? (
                  <s-button variant="secondary" onClick={() => update("images", { logoUrl: null })}>
                    Remove
                  </s-button>
                ) : null}
              </div>
              {logoError ? (
                <p className={styles.fieldError} role="alert">
                  {logoError}
                </p>
              ) : null}

              <details className={styles.disclosure}>
                <summary className={styles.disclosureSummary}>Or link to an image you already host</summary>
                <s-url-field
                  label="Logo URL"
                  placeholder="https://…"
                  value={draft.images.logoUrl ?? ""}
                  onInput={(event) => update("images", { logoUrl: (event.target as HTMLInputElement).value || null })}
                />
              </details>
            </section>

            {/* ---------------------------------------------- Powered by */}
            <PoweredBySection poweredBy={poweredBy} fetcher={poweredByFetcher} billingHref={`/app/billing${appContextSearch(location.search)}`} />

            {/* ---------------------------------------------- Pro */}
            <section className={styles.block} aria-labelledby="brand-pro">
              <h2 id="brand-pro" className={styles.blockTitle}>
                More with Pro {canUseBrandStudio ? <s-badge tone="success">On your plan</s-badge> : null}
              </h2>

              {!canUseBrandStudio ? (
                // What Pro actually does. The prompt that shipped promised to "pull your
                // primary colour and logo straight from Shopify's own Brand settings"; there
                // is no such API, and the action never did that.
                <s-banner tone="info" heading="Pro adds four things here">
                  <s-paragraph>
                    Saved themes you can switch between, an AI suggestion for your accent and type,
                    one-click copying of your brand into your review emails, and control over
                    content width and motion.
                  </s-paragraph>
                  <div className={styles.bannerActions}>
                    <s-button variant="secondary" href={`/app/billing${appContextSearch(location.search)}`}>
                      See plans
                    </s-button>
                  </div>
                </s-banner>
              ) : (
                <>
                  <h3 className={styles.subTitle}>Saved themes</h3>
                  <div className={styles.inlineForm}>
                    <div className={styles.grow}>
                      <s-text-field
                        label="Save the current look as"
                        placeholder="e.g. Holiday"
                        value={newThemeName}
                        onInput={(event) => setNewThemeName((event.target as HTMLInputElement).value)}
                      />
                    </div>
                    <s-button
                      variant="secondary"
                      onClick={createTheme}
                      {...(!newThemeName.trim() || themeBusy ? { disabled: true } : {})}
                    >
                      Save theme
                    </s-button>
                  </div>
                  {savedThemes.length === 0 ? (
                    <p className={styles.subNote}>No saved themes yet.</p>
                  ) : (
                    <ul className={styles.themeList}>
                      {savedThemes.map((theme) => (
                        <li key={theme.id} className={styles.themeItem}>
                          <span className={styles.themeName}>{theme.name}</span>
                          {theme.isActive ? (
                            <s-badge tone="success">In use</s-badge>
                          ) : (
                            <s-button
                              variant="secondary"
                              onClick={() => setActiveTheme(theme.id)}
                              {...(themeBusy ? { disabled: true } : {})}
                            >
                              Switch to it
                            </s-button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  <h3 className={styles.subTitle}>AI suggestion</h3>
                  <p className={styles.subNote}>An accent colour and type feel, suggested from your store. Nothing changes until you use it and apply.</p>
                  {suggestion ? (
                    <div className={styles.suggestion}>
                      <span
                        className={styles.suggestionSwatch}
                        style={{ background: suggestion.starColor }}
                        aria-hidden="true"
                      />
                      <span className={styles.suggestionText}>
                        <code>{suggestion.starColor}</code>
                        {suggestion.rationale ? ` — ${suggestion.rationale}` : ""}
                      </span>
                      <div className={styles.inlineActions}>
                        <s-button variant="secondary" onClick={useSuggestion}>
                          Use it
                        </s-button>
                        <s-button
                          variant="secondary"
                          onClick={requestSuggestion}
                          {...(suggesting ? { disabled: true } : {})}
                        >
                          {suggesting ? "Thinking…" : "Another"}
                        </s-button>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.inlineActions}>
                      <s-button
                        variant="secondary"
                        onClick={requestSuggestion}
                        {...(suggesting ? { disabled: true } : {})}
                      >
                        {suggesting ? "Thinking…" : "Suggest one"}
                      </s-button>
                    </div>
                  )}
                  {aiError ? (
                    <p className={styles.fieldError} role="alert">
                      {aiError}
                    </p>
                  ) : null}

                  <h3 className={styles.subTitle}>Your emails</h3>
                  <p className={styles.subNote}>
                    Applying everywhere already copies your accent and logo into the three request
                    emails. This copies the last applied ones again, without changing anything else.
                  </p>
                  <div className={styles.inlineActions}>
                    <s-button variant="secondary" onClick={syncEmail} {...(syncingEmail ? { disabled: true } : {})}>
                      {syncingEmail ? "Copying…" : "Copy into emails again"}
                    </s-button>
                  </div>
                  {dirty ? (
                    <p className={styles.subNote}>
                      You have changes that are not applied yet — this copies what is live, not those.
                    </p>
                  ) : null}

                  <h3 className={styles.subTitle}>Width and motion</h3>
                  <div className={styles.fieldGrid}>
                    <s-number-field
                      label="Widest the reviews section gets"
                      details="In pixels. Leave blank for the default, 1200."
                      min={320}
                      value={draft.layout.maxContentWidth ? String(draft.layout.maxContentWidth) : ""}
                      onInput={(event) => {
                        const raw = (event.target as HTMLInputElement).value;
                        update("layout", { maxContentWidth: raw ? Number(raw) : null });
                      }}
                    />
                    <s-select
                      label="Motion"
                      value={draft.animation.motion}
                      onChange={(event) =>
                        update("animation", { motion: (event.target as HTMLSelectElement).value as "full" | "reduced" })
                      }
                    >
                      <s-option value="full">Full</s-option>
                      <s-option value="reduced">Reduced, for everyone</s-option>
                    </s-select>
                  </div>
                </>
              )}
            </section>

            {/* ---------------------------------------------- One surface */}
            <section className={styles.block} aria-labelledby="brand-surface-head">
              <h2 id="brand-surface-head" className={styles.blockTitle}>Give one widget its own look</h2>
              <p className={styles.subNote}>
                Everything follows your brand unless you set something here. Only the values you
                change are kept — the rest keep following your brand, even when you change it later.
              </p>

              <s-select
                label="Widget"
                value={surface}
                onChange={(event) => chooseSurface((event.target as HTMLSelectElement).value as SurfaceKey)}
              >
                {SURFACE_KEYS.map((key) => (
                  <s-option key={key} value={key}>
                    {key in overrides ? `${SURFACE_LABELS[key]} — has its own look` : SURFACE_LABELS[key]}
                  </s-option>
                ))}
              </s-select>

              <p className={styles.subNote} role="status" aria-live="polite">
                {hasSavedOverride
                  ? `${SURFACE_LABELS[surface]} has its own look.`
                  : `${SURFACE_LABELS[surface]} follows your brand.`}
              </p>

              <div className={styles.fieldGrid}>
                <ColourField
                  id="override-star"
                  label={`Accent${isOverridden("colors", "starColor") ? " — its own" : " — from your brand"}`}
                  value={overrideResolved.colors.starColor}
                  onChange={(value) => updateOverride("colors", { starColor: value })}
                />
                <ColourField
                  id="override-surface"
                  label={`Background${isOverridden("colors", "surfaceColor") ? " — its own" : " — from your brand"}`}
                  value={overrideResolved.colors.surfaceColor}
                  onChange={(value) => updateOverride("colors", { surfaceColor: value })}
                />
              </div>
              <s-select
                label={`Buttons${isOverridden("buttons", "style") ? " — its own" : " — from your brand"}`}
                value={overrideResolved.buttons.style}
                onChange={(event) =>
                  updateOverride("buttons", {
                    style: (event.target as HTMLSelectElement).value as "solid" | "outline" | "ghost",
                  })
                }
              >
                <s-option value="solid">Filled</s-option>
                <s-option value="outline">Outline</s-option>
                <s-option value="ghost">Ghost</s-option>
              </s-select>
              <RangeField
                id="override-radius"
                label={`Corner radius${isOverridden("corners", "radius") ? " — its own" : " — from your brand"}`}
                min={0}
                max={24}
                step={1}
                value={overrideResolved.corners.radius}
                display={`${overrideResolved.corners.radius}px`}
                onChange={(value) => updateOverride("corners", { radius: value })}
              />

              <div className={styles.inlineActions}>
                <s-button
                  variant="secondary"
                  onClick={saveOverride}
                  {...(overrideBusy || Object.keys(overrideDraft).length === 0 ? { disabled: true } : {})}
                >
                  {overrideBusy ? "Saving…" : `Save for ${SURFACE_LABELS[surface]}`}
                </s-button>
                {hasSavedOverride ? (
                  <s-button
                    variant="secondary"
                    tone="critical"
                    onClick={() => requestReset({ scope: "surface", surfaceKey: surface })}
                    {...(overrideBusy ? { disabled: true } : {})}
                  >
                    Follow my brand again
                  </s-button>
                ) : Object.keys(overrideDraft).length > 0 ? (
                  // Nothing saved for this widget, so clearing is a discard: no row to delete,
                  // no confirmation, no round trip.
                  <s-button variant="secondary" onClick={() => setOverrideDraft({})}>
                    Clear
                  </s-button>
                ) : null}
              </div>
            </section>

            <section className={styles.block} aria-labelledby="brand-reset">
              <h2 id="brand-reset" className={styles.blockTitle}>Start over</h2>
              <p className={styles.subNote}>
                Puts your brand back to the default look, straight away. Widgets with their own look keep it.
              </p>
              <div className={styles.inlineActions}>
                <s-button
                  variant="secondary"
                  tone="critical"
                  onClick={() => requestReset({ scope: "global" })}
                  {...(applying ? { disabled: true } : {})}
                >
                  Reset to the default look
                </s-button>
              </div>
            </section>
          </div>

          {/* ---------------------------------------------- Preview */}
          <div className={styles.preview}>
            <h2 className={styles.columnTitle}>Preview</h2>
            <div className={styles.scope} role="group" aria-label="What the preview shows">
              <button
                type="button"
                className={scope === "global" ? styles.scopeActive : styles.scopeOption}
                aria-pressed={scope === "global"}
                onClick={() => setScope("global")}
              >
                Every widget
              </button>
              <button
                type="button"
                className={scope !== "global" ? styles.scopeActive : styles.scopeOption}
                aria-pressed={scope !== "global"}
                onClick={() => setScope(surface)}
              >
                {SURFACE_LABELS[surface]}
              </button>
            </div>

            <PreviewFrame
              src="/appearance-preview"
              message={previewMessage}
              readySource="imagyn-appearance-preview-ready"
              title="Brand preview"
              initialViewport="tablet"
              caveat="Drawn by your storefront's own stylesheet and appearance script, from sample reviews."
            />

            {/* Real checks over the merchant's own colours, for the tokens actually on screen,
                so a widget's own unreadable accent is caught as well as the global one. */}
            {contrastWarnings.length > 0 ? (
              <s-banner tone="warning" heading="Some of these colours will be hard to read">
                <ul className={styles.warningList}>
                  {contrastWarnings.map((warning) => (
                    <li key={warning.pair}>
                      {warning.pair === "text-on-surface"
                        ? `Text against the background is ${warning.ratio.toFixed(1)}:1. Aim for 4.5:1 or more.`
                        : warning.pair === "star-on-surface"
                          ? "The stars are nearly the same colour as the background, so ratings will look blank."
                          : "The stars are too close to grey, so three stars will look the same as five."}
                    </li>
                  ))}
                </ul>
              </s-banner>
            ) : null}
          </div>
        </div>
      </s-section>

      {/* Names the scope, and what it will not touch. A merchant resetting one widget should
          not have to wonder whether their whole brand goes with it. */}
      <s-modal
        id={RESET_MODAL}
        heading={
          pendingReset?.scope === "surface"
            ? `Make ${SURFACE_LABELS[pendingReset.surfaceKey]} follow your brand again?`
            : "Reset your brand to the default look?"
        }
      >
        <s-paragraph>
          {pendingReset?.scope === "surface"
            ? `This removes only ${SURFACE_LABELS[pendingReset.surfaceKey]}'s own look. Your brand and every other widget are unchanged.`
            : "This replaces your colours, type and shape with the defaults, and it happens straight away. Widgets with their own look keep it. Your logo is cleared too."}
        </s-paragraph>
        <div className={styles.modalActions}>
          <s-button variant="secondary" onClick={() => resetModal.hide()}>
            Keep it
          </s-button>
          <s-button
            variant="primary"
            tone="critical"
            {...(applying || overrideBusy ? { disabled: true } : {})}
            onClick={confirmReset}
          >
            {pendingReset?.scope === "surface" ? "Follow my brand" : "Reset it"}
          </s-button>
        </div>
      </s-modal>
    </s-page>
  );
}

/* ------------------------------------------------------------------ small parts */

function LookButton({
  label,
  description,
  selected,
  swatch,
  onSelect,
}: {
  label: string;
  description: string;
  selected: boolean;
  swatch?: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={selected ? styles.lookActive : styles.look}
      aria-pressed={selected}
      onClick={onSelect}
    >
      {swatch ? <span className={styles.lookSwatch} style={{ background: swatch }} aria-hidden="true" /> : null}
      <span className={styles.lookLabel}>{label}</span>
      <span className={styles.lookDescription}>{description}</span>
    </button>
  );
}

/** A native colour input with its hex beside it. See the carousel editor for why native. */
function ColourField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className={styles.colourRow} htmlFor={id}>
      <span className={styles.controlLabel}>{label}</span>
      <span className={styles.colourControl}>
        <input
          id={id}
          type="color"
          className={styles.colourInput}
          value={toDisplayHex(value)}
          onChange={(event) => onChange(event.target.value)}
        />
        <code className={styles.colourValue}>{toDisplayHex(value)}</code>
      </span>
    </label>
  );
}

function RangeField({
  id,
  label,
  min,
  max,
  step,
  value,
  display,
  onChange,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string;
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
          {display}
        </output>
      </span>
    </label>
  );
}

/** "Powered by Imagyn Reviews" under the storefront widgets. Saves on its own, at once: it is
 *  a storefront switch, not part of the brand draft the save bar commits. */
function PoweredBySection({
  poweredBy,
  fetcher,
  billingHref,
}: {
  poweredBy: AppearanceScreenData["poweredBy"];
  fetcher: ReturnType<typeof useFetcher<AppearanceActionData>>;
  billingHref: string;
}) {
  const pending = fetcher.state !== "idle" && fetcher.formData?.get("_intent") === "setPoweredBy";
  const saved = fetcher.data && fetcher.data.ok && fetcher.data.intent === "setPoweredBy" ? fetcher.data.showing : null;
  const showing = pending ? fetcher.formData?.get("show") === "true" : (saved ?? poweredBy.showing);
  const error = fetcher.data && !fetcher.data.ok && fetcher.data.intent === "setPoweredBy" ? fetcher.data.error : null;

  const toggle = (show: boolean) => {
    const formData = new FormData();
    formData.set("_intent", "setPoweredBy");
    formData.set("show", String(show));
    fetcher.submit(formData, { method: "post" });
  };

  return (
    <section className={styles.block} aria-labelledby="brand-powered-by">
      <h2 id="brand-powered-by" className={styles.blockTitle}>
        Powered by Imagyn Reviews
      </h2>
      <p className={styles.subNote}>
        A small Imagyn Reviews mark under your Product Reviews, carousels and Reviews Summary — once per widget,
        never inside a review. It names the review platform; it does not say your store is certified.
      </p>
      <s-checkbox
        label="Show “Powered by Imagyn Reviews” on my storefront"
        checked={showing}
        {...(poweredBy.lockedOn || pending ? { disabled: true } : {})}
        onChange={(event) => toggle((event.target as HTMLInputElement).checked)}
      />
      {poweredBy.lockedOn ? (
        <p className={styles.subNote}>
          Hiding it is part of Pro. <s-link href={billingHref}>Compare plans</s-link>
        </p>
      ) : null}
      {error ? (
        <s-banner tone="critical">
          <s-paragraph>{error}</s-paragraph>
        </s-banner>
      ) : null}
    </section>
  );
}
