// Widgets → Product Reviews → Customize.
//
// Every control here is a real setting the storefront block reads (productReviewsSettings.shared.ts
// for the list, reviews-widget.js for what each one does). The preview is the storefront's own
// script and stylesheets in a frame (widget-preview.storefront.tsx), fed this draft — with the
// store's own reviews, sample reviews, or none — so what it shows is what the block renders.
//
// Where things live: this page decides how the block looks and behaves; Brand Studio decides
// colours, type and corners for every widget; the theme editor decides where the block goes, and
// a setting changed there for one block wins for that block.
import { useEffect, useMemo, useState } from "react";
import { useFetcher, useLoaderData, useLocation } from "react-router";

import { appContextSearch } from "../ui/appContextSearch";
import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { PreviewFrame } from "../ui/PreviewFrame";
import { showToast } from "../ui/toast";
import {
  DEFAULT_PRODUCT_REVIEWS_SETTINGS,
  HEADING_MAX_LENGTH,
  normalizeProductReviewsSettings,
  PRO_LAYOUTS,
  THEME_EDITOR_SETTINGS,
  type ProductReviewsPreviewData,
  type ProductReviewsSettings,
} from "../../services/productReviewsSettings.shared";
import styles from "../../styles/app.widgets.carousel.next.module.css";

export interface ProductReviewsScreenData {
  settings: ProductReviewsSettings;
  canUseAdvancedLayout: boolean;
  /** The store's own reviews for the preview, or null when it has none published yet. */
  preview: ProductReviewsPreviewData | null;
}

type ActionData = { ok: boolean; error?: string; settings?: ProductReviewsSettings };
type Key = keyof ProductReviewsSettings;

type Control =
  | { key: Key; label: string; hint?: string; kind: "switch" }
  | { key: Key; label: string; hint?: string; kind: "select"; options: Array<[string, string]> }
  | { key: Key; label: string; hint?: string; kind: "range"; min: number; max: number; step: number; suffix: string }
  | { key: Key; label: string; hint?: string; kind: "text"; placeholder: string };

interface Group {
  key: string;
  label: string;
  summary: string;
  controls: Control[];
  /** Controls shown only while this returns true (e.g. gallery options while the gallery is on). */
  visibleWhen?: (settings: ProductReviewsSettings) => boolean;
  dependent?: Key[];
}

export const PRODUCT_REVIEWS_GROUPS: Group[] = [
  {
    key: "layout",
    label: "Layout",
    summary: "How reviews are arranged",
    controls: [
      {
        key: "layout",
        label: "Layout",
        hint: "Cards and carousel are part of Pro. On Free the storefront shows the list.",
        kind: "select",
        options: [
          ["list", "List"],
          ["grid", "Cards (Pro)"],
          ["carousel", "Carousel (Pro)"],
        ],
      },
      { key: "density", label: "Spacing", kind: "select", options: [["comfortable", "Comfortable"], ["compact", "Compact"]] },
    ],
  },
  {
    key: "header",
    label: "Header",
    summary: "Heading, rating and summary",
    controls: [
      { key: "heading", label: "Section heading", hint: "Leave empty to keep “Ratings & Reviews”.", kind: "text", placeholder: "Ratings & Reviews" },
      { key: "showAverageRating", label: "Show the average rating", kind: "switch" },
      { key: "showReviewCount", label: "Show the review count", kind: "switch" },
      { key: "showHistogram", label: "Show the rating breakdown", kind: "switch" },
      { key: "showRecommendation", label: "Show “% of customers recommend”", hint: "The share of reviews rated 4 or 5 stars.", kind: "switch" },
      {
        key: "showAiSummary",
        label: "Show the AI review summary",
        hint: "Shown once a summary has been generated and AI summaries are on for product reviews in Settings → Google, SEO & AI.",
        kind: "switch",
      },
      {
        key: "showWriteReviewButton",
        label: "Show “Write a review”",
        hint: "Hidden anyway while storefront reviews are off in Publishing & moderation.",
        kind: "switch",
      },
    ],
  },
  {
    key: "gallery",
    label: "Customer photos",
    summary: "Photos and videos from published reviews",
    controls: [
      {
        key: "showGallery",
        label: "Show customer photos and videos",
        hint: "Shown only when a published review of the product has a photo or video.",
        kind: "switch",
      },
      { key: "galleryLayout", label: "Arrangement", kind: "select", options: [["strip", "One row that scrolls"], ["grid", "Grid"]] },
      { key: "galleryThumbSize", label: "Size", kind: "select", options: [["small", "Small"], ["medium", "Medium"], ["large", "Large"]] },
      { key: "galleryAspect", label: "Shape", kind: "select", options: [["square", "Square"], ["portrait", "Portrait (4:5)"], ["landscape", "Landscape (4:3)"]] },
      { key: "galleryMaxItems", label: "Shown before “Show all”", kind: "range", min: 4, max: 24, step: 1, suffix: "" },
    ],
    visibleWhen: (settings) => settings.showGallery,
    dependent: ["galleryLayout", "galleryThumbSize", "galleryAspect", "galleryMaxItems"],
  },
  {
    key: "cards",
    label: "Review cards",
    summary: "What each review shows",
    controls: [
      { key: "showAvatar", label: "Show the reviewer's initials", kind: "switch" },
      { key: "showReviewerName", label: "Show the reviewer's name", kind: "switch" },
      { key: "showDate", label: "Show the date", kind: "switch" },
      { key: "showTitle", label: "Show the review title", kind: "switch" },
      { key: "showVerifiedBadge", label: "Show Verified Buyer marks", hint: "Only ever on reviews with verification evidence.", kind: "switch" },
      { key: "showCardMedia", label: "Show photos and videos in each review", kind: "switch" },
      { key: "showHelpful", label: "Show “Was this helpful?”", kind: "switch" },
      { key: "showReply", label: "Show your replies", kind: "switch" },
    ],
  },
  {
    key: "sorting",
    label: "Sorting and paging",
    summary: "Order, filters and page size",
    controls: [
      {
        key: "defaultSort",
        label: "Sort reviews by",
        hint: "Shoppers can change it while filters are shown.",
        kind: "select",
        options: [
          ["recent", "Most recent"],
          ["helpful", "Most helpful"],
          ["highest", "Highest rating"],
          ["lowest", "Lowest rating"],
        ],
      },
      { key: "showFilters", label: "Show rating, photo and sort filters", kind: "switch" },
      { key: "reviewsPerPage", label: "Reviews per page", kind: "range", min: 1, max: 50, step: 1, suffix: "" },
      { key: "showLoadMoreButton", label: "Show “Load more reviews”", kind: "switch" },
    ],
  },
];

type PreviewSource = "store" | "sample" | "empty";

export function ProductReviewsScreen() {
  const { settings: persisted, canUseAdvancedLayout, preview } = useLoaderData() as ProductReviewsScreenData;
  const fetcher = useFetcher<ActionData>();
  const location = useLocation();
  const search = appContextSearch(location.search);

  const [draft, setDraft] = useState(persisted);
  const [saved, setSaved] = useState(persisted);
  const [source, setSource] = useState<PreviewSource>(preview ? "store" : "sample");

  const saving = fetcher.state !== "idle";
  const error = fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;

  useEffect(() => {
    if (!fetcher.data?.ok || !fetcher.data.settings) return;
    setSaved(fetcher.data.settings);
    setDraft(fetcher.data.settings);
    showToast("Product Reviews settings saved.");
  }, [fetcher.data]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  // The heading is kept as typed (a trailing space mid-word must survive the next keystroke) and
  // normalized on save; everything else is normalized as it changes.
  const set = (key: Key, value: unknown) =>
    setDraft((previous) =>
      key === "heading"
        ? { ...previous, heading: typeof value === "string" ? value : null }
        : { ...normalizeProductReviewsSettings({ ...previous, [key]: value }), heading: previous.heading },
    );

  const save = () => {
    const formData = new FormData();
    formData.set("settings", JSON.stringify(draft));
    fetcher.submit(formData, { method: "post" });
  };

  // What the storefront would actually render: Pro layouts fall back to the list on Free.
  const previewMessage = useMemo(
    () => ({
      source: "imagyn-widget-draft",
      widgetSettings: !canUseAdvancedLayout && PRO_LAYOUTS.includes(draft.layout) ? { ...draft, layout: "list" as const } : draft,
      reviewsData: source === "store" ? preview : source === "empty" ? "empty" : null,
      customization: {},
    }),
    [draft, canUseAdvancedLayout, source, preview],
  );

  return (
    <s-page heading="Product Reviews" inlineSize="large">
      <ContextualSaveBar id="product-reviews-save-bar" open={dirty} saving={saving} onSave={save} onDiscard={() => setDraft(saved)} />

      <div className={styles.pageTop}>
        <BackLink to="/app/widgets" label="Widgets" />
      </div>

      <div className={styles.pageHead}>
        <s-paragraph color="subdued">
          How the Product Reviews block looks and behaves on every product page. Add or move the block in
          Shopify&apos;s theme editor.
        </s-paragraph>
        <div className={styles.pageActions}>
          <s-button variant="primary" onClick={save} {...(!dirty || saving ? { disabled: true } : {})}>
            {saving ? "Saving…" : "Save"}
          </s-button>
          <s-button variant="secondary" onClick={() => setDraft(saved)} {...(!dirty || saving ? { disabled: true } : {})}>
            Discard
          </s-button>
          <s-button variant="secondary" onClick={() => setDraft(DEFAULT_PRODUCT_REVIEWS_SETTINGS)} {...(saving ? { disabled: true } : {})}>
            Reset to defaults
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
          <div className={styles.controls}>
            <h2 className={styles.columnTitle}>Settings</h2>

            {!canUseAdvancedLayout && PRO_LAYOUTS.includes(draft.layout) ? (
              <div className={styles.row}>
                <s-banner tone="info" heading="Cards and carousel are part of Pro">
                  <s-paragraph>Your storefront shows the list layout until you upgrade. The preview shows what shoppers see now.</s-paragraph>
                  <s-button slot="secondary-actions" href={`/app/billing${search}`}>
                    See Pro
                  </s-button>
                </s-banner>
              </div>
            ) : null}

            {PRODUCT_REVIEWS_GROUPS.map((group, index) => (
              <details key={group.key} className={styles.group} open={index < 2}>
                <summary className={styles.groupSummary}>
                  <span className={styles.groupTitle}>{group.label}</span>
                  <span className={styles.groupHint}>{group.summary}</span>
                </summary>
                <div className={styles.groupBody}>
                  {group.controls
                    .filter((control) => !group.dependent?.includes(control.key) || !group.visibleWhen || group.visibleWhen(draft))
                    .map((control) => (
                      <ControlRow key={control.key} control={control} value={draft[control.key]} onChange={(value) => set(control.key, value)} />
                    ))}
                </div>
              </details>
            ))}

            <details className={styles.group}>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>Appearance</span>
                <span className={styles.groupHint}>Colours, type and corners</span>
              </summary>
              <div className={styles.groupBody}>
                <s-paragraph>
                  Colours, fonts, corners and buttons come from Brand Studio and apply to every Imagyn widget, so the
                  block matches the rest of your storefront. Brand Studio can also give Product Reviews colours of its
                  own.
                </s-paragraph>
                <s-button href={`/app/appearance${search}`}>Open Brand Studio</s-button>
              </div>
            </details>

            <details className={styles.group}>
              <summary className={styles.groupSummary}>
                <span className={styles.groupTitle}>Theme editor</span>
                <span className={styles.groupHint}>Settings a block can change for itself</span>
              </summary>
              <div className={styles.groupBody}>
                <s-paragraph>
                  The block also has these settings in Shopify&apos;s theme editor. One you change there applies to that
                  block only and takes precedence over this page; ones you leave untouched follow this page.
                </s-paragraph>
                <ul className={styles.themeList}>
                  {THEME_EDITOR_SETTINGS.map((setting) => (
                    <li key={setting.key}>{setting.label}</li>
                  ))}
                </ul>
                <s-paragraph color="subdued">
                  The block&apos;s colour, corner and text-size settings in the theme editor are not applied: colours
                  and type come from Brand Studio.
                </s-paragraph>
              </div>
            </details>
          </div>

          <div className={styles.preview}>
            <h2 className={styles.columnTitle}>Preview</h2>
            <div className={styles.row}>
              <s-select
                label="Preview with"
                value={source}
                onChange={(event) => setSource((event.target as HTMLSelectElement).value as PreviewSource)}
              >
                {preview ? <s-option value="store">Your reviews of {preview.productName}</s-option> : null}
                <s-option value="sample">Sample reviews</s-option>
                <s-option value="empty">A product with no reviews yet</s-option>
              </s-select>
            </div>
            <PreviewFrame
              src="/widget-preview/storefront?widget=reviews"
              message={previewMessage}
              readySource="imagyn-widget-preview-ready"
              title="Product Reviews preview"
              caveat={
                source === "store"
                  ? "Your published reviews, drawn by your storefront's own widget code. Your theme's fonts and colours apply on the storefront."
                  : source === "sample"
                    ? "Sample reviews and photos, for trying settings. Shoppers only ever see your published reviews."
                    : "What shoppers see on a product before its first review."
              }
            />
          </div>
        </div>
      </s-section>
    </s-page>
  );
}

function ControlRow({ control, value, onChange }: { control: Control; value: unknown; onChange: (value: unknown) => void }) {
  const fieldId = `product-reviews-${control.key}`;

  if (control.kind === "switch") {
    return (
      <div className={styles.row}>
        <s-checkbox
          label={control.label}
          {...(control.hint ? { details: control.hint } : {})}
          checked={value === true}
          onChange={(event) => onChange((event.target as HTMLInputElement).checked)}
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
          value={String(value)}
          onChange={(event) => onChange((event.target as HTMLSelectElement).value)}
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

  if (control.kind === "text") {
    return (
      <div className={styles.row}>
        <s-text-field
          label={control.label}
          {...(control.hint ? { details: control.hint } : {})}
          placeholder={control.placeholder}
          maxLength={HEADING_MAX_LENGTH}
          value={typeof value === "string" ? value : ""}
          onInput={(event) => onChange((event.target as HTMLInputElement).value)}
        />
      </div>
    );
  }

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
            min={control.min}
            max={control.max}
            step={control.step}
            value={Number(value)}
            onChange={(event) => onChange(Number(event.target.value))}
          />
          <output className={styles.rangeValue} htmlFor={fieldId}>
            {String(value)}
            {control.suffix}
          </output>
        </span>
      </label>
    </div>
  );
}
