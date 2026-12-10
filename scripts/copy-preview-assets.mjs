// Copies the handful of real theme-extension CSS/JS files the Appearance admin page's
// live preview needs into public/appearance-preview/, so app/routes/app.appearance.preview.tsx
// can render the *actual* storefront component CSS (pixel-accurate) instead of a
// hand-rolled mock. extensions/imagyn-review-widgets/assets/ remains the one source of
// truth — this directory is generated, not authored, and is gitignored.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

const SOURCE_DIR = join(root, "extensions/imagyn-review-widgets/assets");
const TARGET_DIR = join(root, "public/appearance-preview");

const FILES = [
  "imagyn-tokens.css",
  "imagyn-typography.css",
  "imagyn-utilities.css",
  "imagyn-component-badge.css",
  "imagyn-component-summary.css",
  // The histogram is where a strong brand colour does the most visible damage, so the
  // preview has to include it — see appearance-preview.tsx.
  "imagyn-component-histogram.css",
  "imagyn-component-ratings-section.css",
  "imagyn-component-review-card.css",
  "imagyn-component-button.css",
  "imagyn-component-tag.css",
  // One stylesheet per previewable surface — the preview now shows the widgets that belong
  // to the surface the merchant selected, not one generic stack (see appearance-preview.tsx).
  "imagyn-component-trust-badge.css",
  "imagyn-component-carousel.css",
  // The Review Carousel editor's preview frame (app/routes/widget-preview.carousel.tsx)
  // renders the skeleton primitives while it waits for its first message.
  "imagyn-component-skeleton.css",
  "imagyn-component-video-carousel.css",
  "imagyn-component-floating-reviews.css",
  "imagyn-appearance.js",
  // The storefront widgets edited in the app, previewed by widget-preview.storefront.tsx with
  // their real scripts.
  "imagyn-component-modal.css",
  "imagyn-component-empty-state.css",
  "imagyn-component-media-gallery.css",
  "imagyn-component-lightbox.css",
  "rating-badge.css",
  "collection-rating-badges.css",
  "reviews-widget.css",
  "trust-badge.js",
  "rating-badge.js",
  "collection-rating-badges.js",
  "ai-review-summary.js",
  "store-ai-summary.js",
  "reviews-widget.js",
  "imagyn-component-store-reviews.css",
  "store-reviews.js",
  "floating-reviews.js",
  "video-reviews-carousel.js",
];

mkdirSync(TARGET_DIR, { recursive: true });

for (const file of FILES) {
  copyFileSync(join(SOURCE_DIR, file), join(TARGET_DIR, file));
}

console.log(`Copied ${FILES.length} appearance preview assets to public/appearance-preview/`);
