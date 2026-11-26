// The carousel preview must not drift from the storefront.
//
// The preview frame owns its slide markup, because the storefront builds markup at runtime in
// review-carousel.js from an app-proxy response the admin cannot call. That makes the preview
// a port, and a port drifts silently: the storefront renames a class, the preview keeps the old
// one, the storefront CSS stops matching it, and the merchant sees a preview the shopper never
// will. These pin the port to the original.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { loader } from "./widget-preview.carousel";

const storefront = readFileSync("extensions/imagyn-review-widgets/assets/review-carousel.js", "utf8");
const carouselCss = readFileSync("extensions/imagyn-review-widgets/assets/imagyn-component-carousel.css", "utf8");
const copyScript = readFileSync("scripts/copy-preview-assets.mjs", "utf8");

async function previewHtml() {
  const response = await loader();
  return response.text();
}

/** Every `imagyn-…` class name a string mentions inside a class="…" attribute. */
function classNames(source: string): Set<string> {
  const out = new Set<string>();
  for (const [, value] of source.matchAll(/class="([^"]*)"/g)) {
    // Only whole class tokens. The frame builds class strings by concatenation
    // ('imagyn-review-card' + (media ? …)), so a raw split also yields fragments with quotes.
    for (const name of value.split(/\s+/)) if (/^imagyn-[a-z0-9_-]+$/.test(name)) out.add(name);
  }
  return out;
}

describe("the preview frame's markup is the storefront's", () => {
  // The storefront's markup comes from three places, not one: review_carousel.liquid draws the
  // container, viewport and track; review-carousel.js draws the slides and toggles the active
  // dot with classList; the shared star renderer draws the stars. A class in the preview has to
  // exist in at least one of them — otherwise the frame would be inventing structure the
  // shopper never gets. (Not "is styled": the storefront itself emits some purely structural
  // hooks, such as the summary badge's label, that no rule targets.)
  it("uses only classes the storefront emits", async () => {
    const preview = classNames(await previewHtml());
    const liquid = readFileSync("extensions/imagyn-review-widgets/blocks/review_carousel.liquid", "utf8");
    // imagyn-appearance.js defines ImagynShared.renderStars, which review-carousel.js calls.
    const shared = readFileSync("extensions/imagyn-review-widgets/assets/imagyn-appearance.js", "utf8");
    const emitted = [storefront, liquid, shared].join("\n");

    const notEmitted = [...preview].filter((name) => !emitted.includes(name));
    expect(notEmitted, `classes the storefront never emits: ${notEmitted.join(", ")}`).toEqual([]);
  });

  it("emits the slide's essential parts", async () => {
    const html = await previewHtml();
    for (const name of [
      "imagyn-carousel__slide",
      "imagyn-carousel__content",
      "imagyn-carousel__text",
      "imagyn-review-card__title",
      "imagyn-review-card__body",
      "imagyn-review-card__stars",
      "imagyn-review-card__name",
      "imagyn-review-card__date",
      "imagyn-carousel__media-wrap",
      "imagyn-carousel__product",
      "imagyn-carousel__product-name",
    ]) {
      expect(html, `the preview never renders ${name}`).toContain(name);
    }
  });

  // The same flag names, because the frame receives rendererSettings() — the storefront's own
  // vocabulary — rather than the dashboard's.
  it("consults the same settings flags the storefront renderer does", async () => {
    const html = await previewHtml();
    for (const flag of ["showRating", "showName", "showDate", "showProduct", "showProductImage", "showImages", "showVideo"]) {
      expect(storefront, `the storefront no longer reads ${flag}`).toContain(`settings.${flag}`);
      expect(html, `the preview does not read ${flag}`).toContain(`settings.${flag}`);
    }
  });

  it("applies the inline style the way the storefront does — to the container, verbatim", () => {
    expect(storefront).toMatch(/container\.style\.cssText \+= ";" \+ data\.carouselCss/);
  });

  // The seven structural attributes. If the storefront adds an eighth, the preview has to too.
  it("drives the same structural data attributes", () => {
    const attributes = [...storefront.matchAll(/setAttr\("(data-imagyn-[a-z-]+)"/g)].map((match) => match[1]);
    expect(attributes.length).toBe(7);

    const screen = readFileSync("app/components/carousel/CarouselScreen.tsx", "utf8");
    for (const attribute of attributes) {
      expect(screen, `the editor never sends ${attribute}`).toContain(`"${attribute}"`);
      expect(carouselCss, `the storefront CSS no longer styles ${attribute}`).toContain(attribute);
    }
  });
});

describe("the preview frame's assets", () => {
  it("links only stylesheets the copy script actually copies", async () => {
    const html = await previewHtml();
    const linked = [...html.matchAll(/href="\/appearance-preview\/([^"]+)"/g)].map((match) => match[1]);
    const scripts = [...html.matchAll(/src="\/appearance-preview\/([^"]+)"/g)].map((match) => match[1]);

    expect(linked.length).toBeGreaterThan(3);
    for (const file of [...linked, ...scripts]) {
      expect(copyScript, `${file} is linked but never copied`).toContain(`"${file}"`);
    }
  });
});

describe("the preview frame's channel", () => {
  it("accepts messages only from this app's own origin", async () => {
    const html = await previewHtml();
    expect(html).toContain("event.origin !== window.location.origin");
    expect(html).toContain('event.data.source !== "imagyn-carousel-draft"');
  });

  it("never posts to a wildcard origin", async () => {
    const html = await previewHtml();
    expect(html).not.toMatch(/postMessage\([^)]*"\*"/);
  });

  it("escapes every review field it writes into markup", async () => {
    const html = await previewHtml();
    // Customer-written text goes into innerHTML here. Each field must pass through escapeHtml.
    for (const field of ["review.title", "review.content", "review.reviewerName", "review.product.name"]) {
      expect(html, `${field} is written unescaped`).toContain(`escapeHtml(${field})`);
    }
  });

  it("serves HTML and is never cached", async () => {
    const response = await loader();
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
