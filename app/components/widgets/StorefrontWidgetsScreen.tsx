// In-app customization of the Trust Badge, Product Rating Badge, Collection Rating Badges and
// the two AI summary blocks, with a live preview drawn by the storefront's own scripts
// (app/routes/widget-preview.storefront.tsx).
//
// The Theme Editor stays the place to install and position a block. Everything a merchant
// tunes about how it looks or what it shows lives here, saved once per store and applied to
// every placement; a value a merchant deliberately changed in the Theme Editor still wins for
// that block (see storefrontWidgets.shared.ts).
import { useEffect, useMemo, useState } from "react";
import { useFetcher, useLoaderData, useLocation, useSearchParams } from "react-router";

import { appContextSearch } from "../ui/appContextSearch";
import { BackLink } from "../ui/BackLink";
import { ContextualSaveBar } from "../ui/ContextualSaveBar";
import { PreviewFrame } from "../ui/PreviewFrame";
import { showToast } from "../ui/toast";
import {
  DEFAULT_STOREFRONT_WIDGETS,
  normalizeStorefrontWidgets,
  type StorefrontWidgetCustomization,
} from "../../services/storefrontWidgets.shared";
import styles from "../../styles/app.widgets.carousel.next.module.css";

export interface StorefrontWidgetsScreenData {
  customization: StorefrontWidgetCustomization;
  /** Whether this store is certified right now — decides what the seal preview shows first. */
  certified: boolean;
  /** Pro entitlement for the Video Reviews Carousel (permissions.canUseVideoReviewsCarousel).
   *  Optional so a fixture without it reads as entitled, which is what the preview harness shows. */
  canUseVideoReviewsCarousel?: boolean;
}

type ActionData = { ok: boolean; error?: string; customization?: StorefrontWidgetCustomization };

type Section = keyof StorefrontWidgetCustomization;

type Control =
  | { key: string; label: string; hint?: string; kind: "select"; options: Array<[string, string]> }
  | { key: string; label: string; hint?: string; kind: "switch" }
  | { key: string; label: string; hint?: string; kind: "color"; emptyLabel: string }
  | { key: string; label: string; hint?: string; kind: "range"; min: number; max: number; step: number; suffix: string };

const SIZE_OPTIONS: Array<[string, string]> = [
  ["compact", "Compact"],
  ["standard", "Standard"],
  ["large", "Large"],
];

const ALIGN_OPTIONS: Array<[string, string]> = [
  ["left", "Left"],
  ["center", "Centre"],
  ["right", "Right"],
];

const SUMMARY_CONTROLS: Control[] = [
  { key: "showHeading", label: "Show the “AI Review Summary” heading", kind: "switch" },
  { key: "alignment", label: "Alignment", kind: "select", options: [["center", "Centre"], ["left", "Left"]] },
  {
    key: "showInsights",
    label: "Show “Loved” and “Could improve”",
    hint: "The lists generated with the summary from the same approved reviews. Nothing shows for a list that is empty.",
    kind: "switch",
  },
];

/** Every control, by widget. The order is the order on screen. */
export const STOREFRONT_WIDGET_SECTIONS: Array<{
  key: Section;
  label: string;
  description: string;
  preview: string;
  controls: Control[];
}> = [
  {
    key: "trustBadge",
    label: "Trust Badge",
    description: "Your verified-purchase rating, with a details panel shoppers can open.",
    preview: "trust",
    controls: [
      {
        key: "design",
        label: "Design",
        hint: "The Imagyn Certified seal appears only while your store is certified and the certification mark is on. Otherwise shoppers see the compact pill.",
        kind: "select",
        options: [
          ["pill", "Compact pill"],
          ["seal", "Imagyn Certified seal"],
        ],
      },
      { key: "style", label: "Badge style", kind: "select", options: [["outline", "Outline"], ["filled", "Filled"]] },
      { key: "size", label: "Size", kind: "select", options: SIZE_OPTIONS },
      { key: "starStyle", label: "Star style", kind: "select", options: [["filled", "Filled"], ["outline", "Outline"]] },
      { key: "starColor", label: "Star colour", kind: "color", emptyLabel: "Brand Studio star colour" },
      { key: "sealColor", label: "Seal colour", hint: "The seal's disc.", kind: "color", emptyLabel: "Black" },
      {
        key: "showCertification",
        label: "Show the Imagyn Certified mark",
        hint: "Shown only while your store meets all four requirements. Turning it off also hides the seal.",
        kind: "switch",
      },
      { key: "alignment", label: "Alignment", kind: "select", options: ALIGN_OPTIONS },
    ],
  },
  {
    key: "ratingBadge",
    label: "Product Rating Badge",
    description: "Stars and the review count beside the price.",
    preview: "rating",
    controls: [
      { key: "size", label: "Size", kind: "select", options: SIZE_OPTIONS },
      { key: "alignment", label: "Alignment", kind: "select", options: ALIGN_OPTIONS },
      { key: "showCount", label: "Show the review count", kind: "switch" },
      { key: "showWriteButton", label: "Show “Write a review”", kind: "switch" },
    ],
  },
  {
    key: "collectionBadge",
    label: "Collection Rating Badges",
    description: "Stars on product cards in collections, search and featured sections.",
    preview: "collection",
    controls: [
      {
        key: "alignment",
        label: "Alignment",
        hint: "Automatic follows each product card's own alignment, so the badge lines up with the price.",
        kind: "select",
        options: [["auto", "Automatic"], ...ALIGN_OPTIONS],
      },
      { key: "size", label: "Size", kind: "select", options: SIZE_OPTIONS },
      { key: "showCount", label: "Show the review count", kind: "switch" },
    ],
  },
  {
    key: "storeReviews",
    label: "Reviews Summary",
    description: "Your overall rating and distribution across all product reviews, usually on the homepage.",
    preview: "storeReviews",
    controls: [
      { key: "size", label: "Size", kind: "select", options: SIZE_OPTIONS },
      { key: "maxWidth", label: "Maximum width", kind: "range", min: 480, max: 1200, step: 20, suffix: "px" },
      { key: "showRating", label: "Show the overall rating", kind: "switch" },
      { key: "showDistribution", label: "Show the rating distribution", kind: "switch" },
      { key: "showCta", label: "Show “Shop and review”", kind: "switch" },
      {
        key: "showAiSummary",
        label: "Show the store AI summary",
        hint: "Hidden automatically when a Store AI Summary block is on the same page, so it never shows twice.",
        kind: "switch",
      },
    ],
  },
  {
    key: "floatingReviews",
    label: "Floating Reviews",
    description: "A reviews tab on every page that opens a drawer. Switch the embed on or off in the theme editor.",
    preview: "floating",
    controls: [
      { key: "position", label: "Tab position", kind: "select", options: [["right", "Right edge"], ["left", "Left edge"]] },
      {
        key: "verticalPosition",
        label: "Height on desktop",
        hint: "Phones always show the tab at the bottom edge.",
        kind: "range",
        min: 10,
        max: 90,
        step: 5,
        suffix: "%",
      },
      { key: "showRating", label: "Show the rating", kind: "switch" },
      { key: "showCount", label: "Show the review count", kind: "switch" },
      { key: "showDistribution", label: "Show the rating breakdown", kind: "switch" },
      { key: "showVerified", label: "Show Verified Buyer marks", hint: "Only ever on reviews from a verified purchase.", kind: "switch" },
      { key: "showMedia", label: "Show customer photos", kind: "switch" },
      { key: "closeOnOverlay", label: "Close when the shopper clicks outside", kind: "switch" },
    ],
  },
  {
    key: "videoCarousel",
    label: "Video Reviews Carousel",
    description: "Customer video reviews in a swipeable row. Layout (cards per row, spacing, shape) stays in the theme editor.",
    preview: "video",
    controls: [
      { key: "colorScheme", label: "Colours", kind: "select", options: [["inherit", "Follow Brand Studio"], ["light", "Light"], ["dark", "Dark"]] },
      { key: "playButtonStyle", label: "Play button", kind: "select", options: [["solid", "Solid"], ["outline", "Outline"], ["minimal", "Minimal"]] },
      { key: "showRating", label: "Show the star rating", kind: "switch" },
      { key: "showName", label: "Show the reviewer's name", kind: "switch" },
      { key: "showVerified", label: "Show Verified Buyer marks", hint: "Only ever on reviews from a verified purchase.", kind: "switch" },
      { key: "showText", label: "Show the review text", kind: "switch" },
      { key: "textLength", label: "Review text length", kind: "range", min: 60, max: 240, step: 10, suffix: " characters" },
      { key: "showProduct", label: "Show the product", kind: "switch" },
      { key: "showProductImage", label: "Show the product image", kind: "switch" },
      { key: "showArrows", label: "Show arrows", kind: "switch" },
      { key: "showDots", label: "Show dots", kind: "switch" },
    ],
  },
  {
    key: "productAiSummary",
    label: "Product AI Summary",
    description: "What reviewers of one product agree on, placed anywhere on its page.",
    preview: "productAi",
    controls: SUMMARY_CONTROLS,
  },
  {
    key: "storeAiSummary",
    label: "Store AI Summary",
    description: "One summary across every approved review in the store.",
    preview: "storeAi",
    controls: SUMMARY_CONTROLS,
  },
];

export function StorefrontWidgetsScreen() {
  const { customization: persisted, certified, canUseVideoReviewsCarousel = true } = useLoaderData() as StorefrontWidgetsScreenData;
  const fetcher = useFetcher<ActionData>();
  const location = useLocation();

  const [draft, setDraft] = useState(persisted);
  const [saved, setSaved] = useState(persisted);
  const [searchParams] = useSearchParams();
  const requested = searchParams.get("widget");
  const [section, setSection] = useState<Section>(
    STOREFRONT_WIDGET_SECTIONS.some((entry) => entry.key === requested) ? (requested as Section) : "trustBadge",
  );
  const [previewCertified, setPreviewCertified] = useState(certified);
  const [previewCardAlign, setPreviewCardAlign] = useState<"left" | "center">("left");

  const saving = fetcher.state !== "idle";
  const error = fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;

  useEffect(() => {
    if (!fetcher.data?.ok || !fetcher.data.customization) return;
    setSaved(fetcher.data.customization);
    setDraft(fetcher.data.customization);
    showToast("Widget settings saved.");
  }, [fetcher.data]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const current = STOREFRONT_WIDGET_SECTIONS.find((entry) => entry.key === section) ?? STOREFRONT_WIDGET_SECTIONS[0];

  const set = (key: string, value: unknown) =>
    setDraft((previous) =>
      normalizeStorefrontWidgets({ ...previous, [section]: { ...previous[section], [key]: value } }),
    );

  const save = () => {
    const formData = new FormData();
    formData.set("customization", JSON.stringify(draft));
    fetcher.submit(formData, { method: "post" });
  };

  const previewMessage = useMemo(
    () => ({
      source: "imagyn-widget-draft",
      customization: draft,
      certified: previewCertified,
      cardAlign: previewCardAlign,
    }),
    [draft, previewCertified, previewCardAlign],
  );

  return (
    <s-page heading="Widget settings" inlineSize="large">
      <ContextualSaveBar
        id="storefront-widgets-save-bar"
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
          These settings apply wherever the block appears on your storefront. Add and move the blocks
          in Shopify&apos;s theme editor; a setting you change there yourself still wins for that block.
        </s-paragraph>
        <div className={styles.pageActions}>
          <s-button variant="primary" onClick={save} {...(!dirty || saving ? { disabled: true } : {})}>
            {saving ? "Saving…" : "Save"}
          </s-button>
          <s-button variant="secondary" onClick={() => setDraft(saved)} {...(!dirty || saving ? { disabled: true } : {})}>
            Discard
          </s-button>
          <s-button
            variant="secondary"
            onClick={() => setDraft((previous) => ({ ...previous, [section]: DEFAULT_STOREFRONT_WIDGETS[section] }))}
            {...(saving ? { disabled: true } : {})}
          >
            Reset this widget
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

            <div className={styles.row}>
              <s-select
                label="Widget"
                value={section}
                onChange={(event) => setSection((event.target as HTMLSelectElement).value as Section)}
              >
                {STOREFRONT_WIDGET_SECTIONS.map((entry) => (
                  <s-option key={entry.key} value={entry.key}>
                    {entry.label}
                  </s-option>
                ))}
              </s-select>
            </div>
            <p className={styles.presetsNote}>{current.description}</p>

            {/* The block is Pro-only and api.reviews.video-carousel.tsx enforces it: on Free it
                renders nothing on the storefront. Said here, with the way to change it, rather
                than leaving the merchant to wonder why a placed block is empty. Settings stay
                editable and take effect the moment the store is on Pro. */}
            {section === "videoCarousel" && !canUseVideoReviewsCarousel ? (
              <div className={styles.row}>
                <s-banner tone="info" heading="Video Reviews Carousel is part of Pro">
                  <s-paragraph>
                    On the Free plan this block shows nothing on your storefront. You can set it up now; it
                    appears as soon as you upgrade.
                  </s-paragraph>
                  <s-button slot="secondary-actions" href={`/app/billing${appContextSearch(location.search)}`}>
                    See Pro
                  </s-button>
                </s-banner>
              </div>
            ) : null}

            {current.controls.map((control) => (
              <ControlRow
                key={`${section}-${control.key}`}
                control={control}
                value={(draft[section] as unknown as Record<string, unknown>)[control.key]}
                onChange={(value) => set(control.key, value)}
                idPrefix={section}
              />
            ))}

            {section === "trustBadge" ? (
              <div className={styles.row}>
                <s-checkbox
                  label="Preview as a certified store"
                  details={certified ? "Your store is certified right now." : "Your store is not certified right now, so shoppers see the pill."}
                  checked={previewCertified}
                  onChange={(event) => setPreviewCertified((event.target as HTMLInputElement).checked)}
                />
              </div>
            ) : null}

            {section === "collectionBadge" ? (
              <div className={styles.row}>
                <s-select
                  label="Preview cards aligned"
                  details="Only changes the preview, to show how Automatic follows the theme."
                  value={previewCardAlign}
                  onChange={(event) => setPreviewCardAlign((event.target as HTMLSelectElement).value as "left" | "center")}
                >
                  <s-option value="left">Left, like most themes</s-option>
                  <s-option value="center">Centred</s-option>
                </s-select>
              </div>
            ) : null}
          </div>

          <div className={styles.preview}>
            <h2 className={styles.columnTitle}>Preview</h2>
            <PreviewFrame
              key={current.preview}
              src={`/widget-preview/storefront?widget=${current.preview}`}
              message={previewMessage}
              readySource="imagyn-widget-preview-ready"
              title={`${current.label} preview`}
              caveat="Drawn by your storefront's own widget code with sample figures. Your store's real reviews, rating and certification appear on the storefront."
            />
          </div>
        </div>
      </s-section>
    </s-page>
  );
}

function ControlRow({
  control,
  value,
  onChange,
  idPrefix,
}: {
  control: Control;
  value: unknown;
  onChange: (value: unknown) => void;
  idPrefix: string;
}) {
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

  const fieldId = `${idPrefix}-${control.key}`;

  if (control.kind === "range") {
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

  const hex = typeof value === "string" ? value : null;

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
            value={hex ?? "#000000"}
            onChange={(event) => onChange(event.target.value)}
          />
          <code className={styles.colorValue}>{hex ?? control.emptyLabel}</code>
          {hex ? (
            <s-button variant="tertiary" onClick={() => onChange(null)}>
              Use default
            </s-button>
          ) : null}
        </span>
      </label>
    </div>
  );
}
