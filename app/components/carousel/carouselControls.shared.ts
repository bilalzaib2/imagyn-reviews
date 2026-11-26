// Every Review Carousel setting, as a control.
//
// WHY A CATALOGUE AND NOT JSX
//
// There are fifty settings. Written out as JSX the editor was 450 lines of near-identical
// rows, and the one failure that matters — a setting losing its control in a rebuild, so a
// merchant can no longer reach something their storefront still obeys — is invisible in that
// form. As data it is checkable: carouselControls.test.ts asserts this list covers every key
// of CarouselSettings exactly once, against the interface read from source.
//
// The labels, hints, options, bounds and step sizes are transcribed from the editor that
// shipped. The bounds themselves are not restated — they are read from CAROUSEL_LIMITS, which
// is also what normalizeCarouselSettings clamps against on the server, so a slider can never
// offer a value the server would quietly change.
import { CAROUSEL_LIMITS, type CarouselSettings } from "../../services/carouselSettings.shared";

type SettingKey = keyof CarouselSettings;

/** A numeric bound in CAROUSEL_LIMITS. Not every numeric setting has one named identically. */
type LimitKey = keyof typeof CAROUSEL_LIMITS;

interface BaseControl {
  key: SettingKey;
  label: string;
  /** A short clarification shown under the label. Only where the label genuinely needs one. */
  hint?: string;
  /** Hidden unless this predicate holds — for a control that only means something in a
   *  particular state, like "maximum lines" when the text is not being shortened. */
  visibleWhen?: (settings: CarouselSettings) => boolean;
}

export type CarouselControl =
  | (BaseControl & { kind: "switch" })
  | (BaseControl & { kind: "color" })
  | (BaseControl & { kind: "select"; options: Array<[string, string]> })
  | (BaseControl & { kind: "range"; limit: LimitKey; step?: number; suffix?: string; min?: number });

export interface CarouselControlGroup {
  key: string;
  label: string;
  summary: string;
  /** Open on arrival. Only the group a merchant most often wants first. */
  defaultOpen?: boolean;
  controls: CarouselControl[];
}

export const CAROUSEL_CONTROL_GROUPS: CarouselControlGroup[] = [
  {
    key: "layout",
    label: "Layout and behaviour",
    summary: "Cards per screen, navigation and autoplay",
    defaultOpen: true,
    controls: [
      { key: "cardsDesktop", label: "Cards on a desktop", kind: "range", limit: "cardsDesktop", min: 1 },
      { key: "cardsTablet", label: "Cards on a tablet", kind: "range", limit: "cardsTablet", min: 1 },
      { key: "cardsMobile", label: "Cards on a phone", kind: "range", limit: "cardsMobile", min: 1 },
      { key: "cardGap", label: "Gap between cards", kind: "range", limit: "cardGap", suffix: "px" },
      { key: "showArrows", label: "Navigation arrows", kind: "switch" },
      {
        key: "arrowPosition",
        label: "Arrow position",
        kind: "select",
        options: [
          ["inside", "Inside the track"],
          ["outside", "Outside the track"],
        ],
        visibleWhen: (settings) => settings.showArrows,
      },
      { key: "showDots", label: "Pagination dots", kind: "switch" },
      {
        key: "dotStyle",
        label: "Dot style",
        kind: "select",
        options: [
          ["dot", "Dots"],
          ["bar", "Bars"],
        ],
        visibleWhen: (settings) => settings.showDots,
      },
      { key: "autoplay", label: "Advance by itself", kind: "switch" },
      {
        key: "autoplaySpeed",
        label: "Seconds on each card",
        kind: "range",
        limit: "autoplaySpeed",
        suffix: "s",
        visibleWhen: (settings) => settings.autoplay,
      },
      { key: "loop", label: "Loop back to the start", kind: "switch" },
      { key: "swipe", label: "Swipe and drag", kind: "switch" },
      {
        key: "animationMs",
        label: "Slide animation",
        hint: "A merchant's choice here is overridden for anyone who asks their system for reduced motion.",
        kind: "range",
        limit: "animationMs",
        step: 50,
        suffix: "ms",
      },
    ],
  },
  {
    key: "content",
    label: "What each card shows",
    summary: "Nine switches, in the order they appear on the card",
    controls: [
      { key: "showRating", label: "Star rating", kind: "switch" },
      { key: "showTitle", label: "Review title", kind: "switch" },
      { key: "showBody", label: "Review text", kind: "switch" },
      { key: "showReviewerName", label: "Reviewer name", kind: "switch" },
      { key: "showVerifiedBadge", label: "Verified buyer badge", kind: "switch" },
      {
        key: "verifiedBadgeStyle",
        label: "Badge style",
        kind: "select",
        options: [
          ["both", "Icon and text"],
          ["icon", "Icon only"],
          ["text", "Text only"],
        ],
        visibleWhen: (settings) => settings.showVerifiedBadge,
      },
      { key: "showDate", label: "Review date", kind: "switch" },
      { key: "showProductName", label: "Product name", kind: "switch" },
      {
        key: "showProductImage",
        label: "Product thumbnail",
        kind: "switch",
        visibleWhen: (settings) => settings.showProductName,
      },
      { key: "showMedia", label: "Review photos and video", kind: "switch" },
    ],
  },
  {
    key: "text",
    label: "Review text",
    summary: "Length, truncation and spacing",
    controls: [
      {
        key: "textDisplay",
        label: "Show",
        kind: "select",
        options: [
          ["truncate", "Shortened"],
          ["full", "The whole review"],
        ],
      },
      {
        key: "maxLines",
        label: "Lines before it is cut",
        kind: "range",
        limit: "maxLines",
        visibleWhen: (settings) => settings.textDisplay === "truncate",
      },
      {
        key: "readMore",
        label: "A “read more” link",
        kind: "switch",
        visibleWhen: (settings) => settings.textDisplay === "truncate",
      },
      { key: "contentSpacing", label: "Spacing between elements", kind: "range", limit: "contentSpacing", suffix: "px" },
    ],
  },
  {
    key: "images",
    label: "Review photos",
    summary: "Placement, size, shape and fit",
    controls: [
      {
        key: "imageVisibility",
        label: "When to show one",
        kind: "select",
        options: [
          ["when-present", "Only when the review has one"],
          ["always", "Always, with a placeholder if there is none"],
          ["never", "Never — text only"],
        ],
      },
      {
        key: "imagePosition",
        label: "Where it sits",
        kind: "select",
        options: [
          ["above", "Above the text"],
          ["below", "Below the text"],
          ["left", "Left of the text"],
          ["right", "Right of the text"],
          ["background", "Behind the whole card"],
        ],
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
      {
        key: "imageSize",
        label: "Size",
        kind: "select",
        options: [
          ["small", "Small"],
          ["medium", "Medium"],
          ["large", "Large"],
          ["custom", "A height I choose"],
        ],
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
      {
        key: "imageCustomHeight",
        label: "Height",
        kind: "range",
        limit: "imageCustomHeight",
        suffix: "px",
        visibleWhen: (settings) => settings.imageVisibility !== "never" && settings.imageSize === "custom",
      },
      {
        key: "imageAspectRatio",
        label: "Shape",
        kind: "select",
        options: [
          ["original", "As uploaded"],
          ["square", "Square, 1:1"],
          ["portrait", "Portrait, 4:5"],
          ["landscape", "Landscape, 16:9"],
        ],
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
      {
        key: "imageFit",
        label: "Fit",
        hint: "Cover crops to fill the shape; contain letterboxes it. Neither distorts the photo.",
        kind: "select",
        options: [
          ["cover", "Cover"],
          ["contain", "Contain"],
        ],
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
      {
        key: "imageRadius",
        label: "Corner radius",
        kind: "range",
        limit: "imageRadius",
        suffix: "px",
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
      {
        key: "imageBorderWidth",
        label: "Border width",
        kind: "range",
        limit: "imageBorderWidth",
        suffix: "px",
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
      {
        key: "imageBorderColor",
        label: "Border colour",
        kind: "color",
        visibleWhen: (settings) => settings.imageVisibility !== "never" && settings.imageBorderWidth > 0,
      },
      {
        key: "imageSpacing",
        label: "Space below the photo",
        kind: "range",
        limit: "imageSpacing",
        suffix: "px",
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
      {
        key: "imageHoverZoom",
        label: "Zoom on hover",
        kind: "switch",
        visibleWhen: (settings) => settings.imageVisibility !== "never",
      },
    ],
  },
  {
    key: "card",
    label: "The card itself",
    summary: "Shape, colour, border, shadow and spacing",
    controls: [
      { key: "cardBackground", label: "Background", kind: "color" },
      { key: "cardRadius", label: "Corner radius", kind: "range", limit: "cardRadius", suffix: "px" },
      { key: "cardPadding", label: "Padding", kind: "range", limit: "cardPadding", suffix: "px" },
      {
        key: "cardBorderStyle",
        label: "Border",
        kind: "select",
        options: [
          ["solid", "Solid"],
          ["dashed", "Dashed"],
          ["none", "None"],
        ],
      },
      {
        key: "cardBorderWidth",
        label: "Border width",
        kind: "range",
        limit: "cardBorderWidth",
        suffix: "px",
        visibleWhen: (settings) => settings.cardBorderStyle !== "none",
      },
      {
        key: "cardBorderColor",
        label: "Border colour",
        kind: "color",
        visibleWhen: (settings) => settings.cardBorderStyle !== "none",
      },
      {
        key: "cardShadow",
        label: "Shadow",
        kind: "select",
        options: [
          ["none", "None"],
          ["subtle", "Subtle"],
          ["medium", "Medium"],
          ["strong", "Strong"],
        ],
      },
      {
        key: "cardMinHeight",
        label: "Minimum height",
        hint: "Zero lets each card size to its own content.",
        kind: "range",
        limit: "cardMinHeight",
        step: 10,
        suffix: "px",
      },
      { key: "equalHeight", label: "Make every card the same height", kind: "switch" },
      { key: "starColor", label: "Star colour", kind: "color" },
      {
        key: "hoverEffect",
        label: "On hover",
        kind: "select",
        options: [
          ["none", "Nothing"],
          ["lift", "Lift"],
          ["zoom", "Zoom"],
        ],
      },
      {
        key: "transitionMs",
        label: "Hover transition",
        kind: "range",
        limit: "transitionMs",
        step: 20,
        suffix: "ms",
        visibleWhen: (settings) => settings.hoverEffect !== "none",
      },
    ],
  },
  {
    key: "type",
    label: "Type",
    summary: "Font, sizes, colour and alignment",
    controls: [
      {
        key: "fontFamily",
        label: "Font",
        kind: "select",
        options: [
          ["theme", "Whatever my theme uses"],
          ["system", "System sans"],
          ["serif", "Serif"],
        ],
      },
      {
        key: "fontWeight",
        label: "Weight",
        kind: "select",
        options: [
          ["regular", "Regular"],
          ["medium", "Medium"],
          ["semibold", "Semibold"],
        ],
      },
      { key: "titleFontSize", label: "Title size", kind: "range", limit: "titleFontSize", suffix: "px" },
      { key: "bodyFontSize", label: "Body size", kind: "range", limit: "bodyFontSize", suffix: "px" },
      { key: "nameFontSize", label: "Name size", kind: "range", limit: "nameFontSize", suffix: "px" },
      { key: "lineHeight", label: "Line height", kind: "range", limit: "lineHeight", step: 0.1 },
      { key: "textColor", label: "Text colour", kind: "color" },
      { key: "mutedTextColor", label: "Secondary text colour", kind: "color" },
      {
        key: "textAlign",
        label: "Alignment",
        kind: "select",
        options: [
          ["left", "Left"],
          ["center", "Centre"],
          ["right", "Right"],
        ],
      },
    ],
  },
];

/** Every setting key the catalogue offers a control for, in presentation order. */
export const CAROUSEL_CONTROL_KEYS: SettingKey[] = CAROUSEL_CONTROL_GROUPS.flatMap((group) =>
  group.controls.map((control) => control.key),
);

/** The bounds a range control offers. Read from CAROUSEL_LIMITS, never restated. */
export function controlBounds(control: Extract<CarouselControl, { kind: "range" }>) {
  const limit = CAROUSEL_LIMITS[control.limit];
  return { min: control.min ?? limit.min, max: limit.max, step: control.step ?? 1 };
}
