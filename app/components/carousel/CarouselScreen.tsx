// The Review Carousel editor, rebuilt on Polaris web components — with a real preview.
//
// THE PREVIEW IS THE POINT OF THIS REBUILD
//
// The editor that shipped previewed itself with a second renderer: CarouselPreviewCard, a
// React component with its own 255-line stylesheet, reproducing the storefront card in a
// different language. Its own comment said the shared custom-property names made drift
// "obvious" — but obvious to whoever reads both files, which is nobody, and the drift was
// already there: the preview drew no product row at all, which is exactly the part of the card
// a storefront bug was hiding (see the mergeCarouselSettings fix in review-carousel.js).
//
// This editor previews through an iframe loading the storefront's own CSS, driven by the exact
// inline style carouselSettings.shared.ts hands the storefront and the exact seven data
// attributes applyStructuralSettings sets. See app/routes/widget-preview.carousel.tsx.
//
// FIFTY CONTROLS, AS DATA
//
// Written as JSX the controls were 450 lines of near-identical rows, and the failure that
// matters — a setting losing its control, leaving a merchant unable to reach something their
// storefront still obeys — is invisible in that form. They are a catalogue now, checked
// against the CarouselSettings interface by carouselControls.test.ts.
//
// WHAT DID NOT CHANGE
//
// One post, carrying one field: `settings`, a JSON blob the action normalizes server-side. The
// presets, the bounds and the defaults all come from carouselSettings.shared.ts as before.
import { useEffect, useMemo, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { PreviewFrame } from "../ui/PreviewFrame";
import { showToast } from "../ui/toast";
import {
  CAROUSEL_CONTROL_GROUPS,
  controlBounds,
  type CarouselControl,
} from "./carouselControls.shared";
import type { PreviewReview } from "./CarouselPreviewCard";
import {
  CAROUSEL_PRESETS,
  DEFAULT_CAROUSEL_SETTINGS,
  applyCarouselPreset,
  carouselCssText,
  normalizeCarouselSettings,
  type CarouselSettings,
} from "../../services/carouselSettings.shared";
import styles from "../../styles/app.widgets.carousel.next.module.css";

/** Exactly what app/routes/app.widgets_.carousel.tsx's loader returns. */
export interface CarouselScreenData {
  settings: CarouselSettings;
  reviews: PreviewReview[];
  usingSampleData: boolean;
}

type CarouselActionData = { ok: boolean; error?: string; settings?: CarouselSettings };

/**
 * The seven data attributes review-carousel.js's applyStructuralSettings sets.
 *
 * Structural choices CSS variables cannot express — which side the image sits on, whether
 * cards stretch, where the arrows go. Kept in the same order as that function, so the two can
 * be read side by side.
 */
function structuralAttributes(settings: CarouselSettings): Record<string, string> {
  return {
    "data-imagyn-image-position": settings.imagePosition,
    "data-imagyn-image-visibility": settings.imageVisibility,
    "data-imagyn-equal-height": settings.equalHeight ? "true" : "false",
    "data-imagyn-arrow-position": settings.arrowPosition,
    "data-imagyn-dot-style": settings.dotStyle,
    "data-imagyn-text-display": settings.textDisplay,
    "data-imagyn-hover": settings.hoverEffect,
  };
}

/**
 * The renderer's own setting vocabulary, which predates the dashboard's.
 *
 * mergeCarouselSettings in review-carousel.js maps these names; the preview frame is a port of
 * that renderer, so it receives the mapped names rather than the dashboard's. Keeping the
 * mapping here, in one place, is what stops the preview and the storefront disagreeing about
 * what "show the product" means.
 */
function rendererSettings(settings: CarouselSettings) {
  const mediaOn = settings.showMedia && settings.imageVisibility !== "never";

  return {
    showTitle: settings.showTitle,
    showBody: settings.showBody,
    showRating: settings.showRating,
    showName: settings.showReviewerName,
    showDate: settings.showDate,
    showVerifiedBadge: settings.showVerifiedBadge,
    showProduct: settings.showProductName,
    showProductImage: settings.showProductImage,
    // "Never show images" has to stop the markup being emitted, not merely hide it: the card
    // carries a --media modifier whose layout assumes a picture is there. Same reasoning, and
    // the same two flags, as mergeCarouselSettings.
    showImages: mediaOn,
    showVideo: mediaOn,
    showDots: settings.showDots,
    showSummary: true,
  };
}

/** The review shape the preview frame renders, which is the storefront payload's shape. */
function previewReviews(reviews: PreviewReview[]) {
  return reviews.map((review) => ({
    id: review.id,
    title: review.title,
    content: review.body,
    rating: review.rating,
    reviewerName: review.reviewerName,
    createdAt: review.date,
    verifiedPurchase: review.verified,
    media: [
      ...review.images.map((url) => ({ url, type: "IMAGE" as const })),
      // The video itself, with its own thumbnail. It used to be a marker whose URL was the
      // first PHOTO, or "" for a video-only review — which drew a broken image in the real
      // admin. With no thumbnail the frame now draws a dark tile and the play mark instead.
      ...(review.hasVideo
        ? [{ url: review.videoUrl ?? "", thumbnailUrl: review.videoThumbnail ?? null, type: "VIDEO" as const }]
        : []),
    ],
    product: review.productName
      ? {
          name: review.productName,
          featuredImage: review.productImage ?? null,
          totalReviews: review.productTotalReviews ?? 0,
          averageRating: review.productAverageRating ?? 0,
        }
      : null,
  }));
}

export function CarouselScreen() {
  const { settings: persisted, reviews, usingSampleData } = useLoaderData() as CarouselScreenData;
  const fetcher = useFetcher<CarouselActionData>();

  const [draft, setDraft] = useState<CarouselSettings>(persisted);
  const [saved, setSaved] = useState<CarouselSettings>(persisted);

  const saving = fetcher.state !== "idle";
  const error = fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;

  useEffect(() => {
    if (!fetcher.data?.ok || !fetcher.data.settings) return;
    // The server normalizes, so what came back is the truth about what is stored — including
    // any value it clamped. Adopting it as both draft and baseline is what makes the save bar
    // close rather than reporting a change the merchant did not make.
    setSaved(fetcher.data.settings);
    setDraft(fetcher.data.settings);
    showToast("Carousel saved.");
  }, [fetcher.data]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  const set = <K extends keyof CarouselSettings>(key: K, value: CarouselSettings[K]) =>
    setDraft((current) => normalizeCarouselSettings({ ...current, [key]: value }));

  const save = () => {
    const formData = new FormData();
    formData.set("settings", JSON.stringify(draft));
    fetcher.submit(formData, { method: "post" });
  };

  // One object, rebuilt only when the draft changes, so PreviewFrame's post effect fires on a
  // real change rather than on every render.
  const previewMessage = useMemo(
    () => ({
      source: "imagyn-carousel-draft",
      css: carouselCssText(draft),
      attributes: structuralAttributes(draft),
      settings: rendererSettings(draft),
      reviews: previewReviews(reviews),
      note: usingSampleData
        ? "Sample reviews — your own appear here once you have approved some."
        : "Your own approved reviews.",
    }),
    [draft, reviews, usingSampleData],
  );

  return (
    <s-page heading="Review Carousel" inlineSize="large">
      <ContextualSaveBar
        id="carousel-save-bar"
        open={dirty}
        saving={saving}
        onSave={save}
        onDiscard={() => setDraft(saved)}
      />

      <div className={styles.pageTop}>
        <BackLink to="/app/widgets" label="Widgets" />
      </div>

      <div className={styles.pageHead}>
        <s-paragraph color="subdued">
          Everything here applies to the Review Carousel on every page it appears on. A theme
          setting you have changed yourself in Shopify&apos;s theme editor still wins for that
          block.
        </s-paragraph>
        <div className={styles.pageActions}>
          <s-button variant="primary" onClick={save} {...(!dirty || saving ? { disabled: true } : {})}>
            {saving ? "Saving…" : "Save"}
          </s-button>
          <s-button
            variant="secondary"
            onClick={() => setDraft(saved)}
            {...(!dirty || saving ? { disabled: true } : {})}
          >
            Discard
          </s-button>
          <s-button
            variant="secondary"
            onClick={() => setDraft(DEFAULT_CAROUSEL_SETTINGS)}
            {...(saving ? { disabled: true } : {})}
          >
            Back to the defaults
          </s-button>
        </div>
      </div>

      {error ? (
        <s-section>
          <s-banner tone="critical" heading="That could not be saved">
            <s-paragraph>{error}</s-paragraph>
          </s-banner>
        </s-section>
      ) : null}

      <s-section>
        <div className={styles.layout}>
          {/* ------------------------------------------------- Controls */}
          <div className={styles.controls}>
            <h2 className={styles.columnTitle}>Settings</h2>

            <div className={styles.presets}>
              <h3 className={styles.presetsTitle}>Start from a preset</h3>
              <p className={styles.presetsNote}>Each one sets every value below. Change anything afterwards.</p>
              <div className={styles.presetList}>
                {CAROUSEL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={styles.preset}
                    onClick={() => setDraft(applyCarouselPreset(draft, preset.id))}
                  >
                    <span className={styles.presetName}>{preset.name}</span>
                    <span className={styles.presetDescription}>{preset.description}</span>
                  </button>
                ))}
              </div>
            </div>

            {CAROUSEL_CONTROL_GROUPS.map((group) => (
              <details key={group.key} className={styles.group} open={group.defaultOpen}>
                <summary className={styles.groupSummary}>
                  <span className={styles.groupTitle}>{group.label}</span>
                  <span className={styles.groupHint}>{group.summary}</span>
                </summary>
                <div className={styles.groupBody}>
                  {group.controls
                    .filter((control) => !control.visibleWhen || control.visibleWhen(draft))
                    .map((control) => (
                      <Control key={control.key} control={control} settings={draft} onChange={set} />
                    ))}
                </div>
              </details>
            ))}
          </div>

          {/* ------------------------------------------------- Preview */}
          <div className={styles.preview}>
            <h2 className={styles.columnTitle}>Preview</h2>
            <PreviewFrame
              src="/widget-preview/carousel"
              message={previewMessage}
              readySource="imagyn-carousel-preview-ready"
              title="Review Carousel preview"
              caveat="Drawn by the same stylesheet your storefront uses, from the settings on the left. Autoplay, swipe and the arrows' own behaviour are not simulated — those are live on the storefront only."
            />
          </div>
        </div>
      </s-section>
    </s-page>
  );
}

/**
 * One control, by kind.
 *
 * `range` is a native input, not s-number-field: these are values a merchant tunes by feel
 * against a live preview, and a slider is how you do that. The stepper is right for a figure
 * someone knows in advance — a reminder delay — and wrong for a corner radius.
 */
function Control({
  control,
  settings,
  onChange,
}: {
  control: CarouselControl;
  settings: CarouselSettings;
  onChange: <K extends keyof CarouselSettings>(key: K, value: CarouselSettings[K]) => void;
}) {
  const value = settings[control.key];
  const fieldId = `carousel-${control.key}`;

  if (control.kind === "switch") {
    return (
      <div className={styles.row}>
        <s-checkbox
          label={control.label}
          {...(control.hint ? { details: control.hint } : {})}
          checked={value as boolean}
          onChange={(event) => onChange(control.key, (event.target as HTMLInputElement).checked as never)}
        />
      </div>
    );
  }

  if (control.kind === "select") {
    return (
      <div className={styles.row}>
        <s-select
          label={control.label}
          {...(control.hint ? { details: control.hint } : {})}
          value={value as string}
          onChange={(event) => onChange(control.key, (event.target as HTMLSelectElement).value as never)}
        >
          {control.options.map(([optionValue, optionLabel]) => (
            <s-option key={optionValue} value={optionValue}>
              {optionLabel}
            </s-option>
          ))}
        </s-select>
      </div>
    );
  }

  if (control.kind === "color") {
    return (
      <div className={styles.row}>
        <label className={styles.colorRow} htmlFor={fieldId}>
          <span className={styles.controlLabel}>
            {control.label}
            {control.hint ? <span className={styles.controlHint}>{control.hint}</span> : null}
          </span>
          <span className={styles.colorControl}>
            <input
              id={fieldId}
              type="color"
              className={styles.colorInput}
              value={value as string}
              onChange={(event) => onChange(control.key, event.target.value as never)}
            />
            <code className={styles.colorValue}>{value as string}</code>
          </span>
        </label>
      </div>
    );
  }

  const bounds = controlBounds(control);

  return (
    <div className={styles.row}>
      <label className={styles.rangeRow} htmlFor={fieldId}>
        <span className={styles.controlLabel}>
          {control.label}
          {control.hint ? <span className={styles.controlHint}>{control.hint}</span> : null}
        </span>
        <span className={styles.rangeControl}>
          <input
            id={fieldId}
            type="range"
            className={styles.rangeInput}
            min={bounds.min}
            max={bounds.max}
            step={bounds.step}
            value={value as number}
            onChange={(event) => onChange(control.key, Number(event.target.value) as never)}
          />
          <output className={styles.rangeValue} htmlFor={fieldId}>
            {value as number}
            {control.suffix ?? ""}
          </output>
        </span>
      </label>
    </div>
  );
}
