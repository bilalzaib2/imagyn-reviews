import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The storefront Trust Badge: the compact pill and the "Verified reviews" seal.
 *
 * Source-level assertions on the shipped extension files, like carouselStorefront.test.ts:
 * the extension is ES5 loaded by Shopify and there is no DOM environment here. What these pin
 * is the contract that matters to a shopper — the seal never claims a certification the store
 * does not hold, and the block's look settings actually reach the element they style. The
 * rendered result was verified in a browser against the real files
 * (tools/storefront-harness/trust.html, certified and ?certified=0, at 1100 and 390px, axe clean).
 */
const EXT = join(process.cwd(), "extensions", "imagyn-review-widgets");
const js = readFileSync(join(EXT, "assets", "trust-badge.js"), "utf8");
const css = readFileSync(join(EXT, "assets", "imagyn-component-trust-badge.css"), "utf8");
const liquid = readFileSync(join(EXT, "blocks", "trust_badge.liquid"), "utf8");
const schema = JSON.parse(liquid.split("{% schema %}")[1].split("{% endschema %}")[0]);
const setting = (id: string) => schema.settings.find((entry: { id?: string }) => entry.id === id);

describe("the Imagyn Certified seal", () => {
  it("is a choice in the Theme Editor, defaulting to the existing pill", () => {
    // Defaulting to the pill keeps every block already placed on a live store looking exactly
    // as it did; a merchant opts into the seal.
    expect(setting("design").options.map((option: { value: string }) => option.value)).toEqual(["pill", "seal"]);
    expect(setting("design").default).toBe("pill");
  });

  it("renders only for a store that is certified now, with the certification mark on", () => {
    expect(js).toMatch(/if \(look\.design === "seal" && isCertified && look\.showCertification\) \{\s*html = renderSeal\(trust, attributes\);\s*\} else \{/);
    // Its claim lines never vary with anything but the real figures.
    expect(js).toContain('<span class="imagyn-trust-seal__title">Imagyn Certified</span>');
    // The subline is when it was last checked, never a static claim of who certifies.
    expect(js).toContain(`'<span class="imagyn-trust-seal__subline">Checked ' + escapeHtml(checked)`);
    expect(js).not.toContain("Verified Store");
    expect(js).not.toContain("Certified by Imagyn");
  });

  // Certification is described only to shoppers of a store that holds it, and says who issues it.
  it("explains certification only for a certified store, and says it is the reviews software's own mark", () => {
    expect(js).toContain("if (isCertified && trust.pillars && trust.pillars.length > 0) {");
    expect(js).toContain("This is not a certification by Shopify, a government or an independent consumer body.");
  });

  it("labels the histogram as verified buyers only, matching the figures beside it", () => {
    expect(js).toContain("Ratings from verified buyers");
    expect(js).not.toContain("Rating distribution");
  });

  it("no longer claims every verified review was confirmed by order data", () => {
    expect(js).not.toContain("confirmed by Shopify order data");
    expect(js).toContain("The store can't add the mark itself.");
  });

  it("is never shown without verified reviews, or while certification is paused", () => {
    const guard = js.indexOf("trust.paused || trust.verifiedReviewCount === 0");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(js.indexOf('look.design === "seal"'));
  });

  it("keeps its visible words in the accessible name and hides only the drawing and glyphs", () => {
    expect(js).not.toMatch(/imagyn-trust-seal"[^>]*aria-label/);
    expect(js).toMatch(/<svg class="imagyn-trust-seal__mark"[^>]*aria-hidden="true"/);
    expect(js).toMatch(/imagyn-trust-seal__stars" aria-hidden="true"/);
    expect(liquid).toContain("'imagyn-utilities.css' | asset_url | stylesheet_tag");
  });

  it("takes its disc colour from the saved Seal colour, black by default", () => {
    expect(setting("seal_color").type).toBe("color");
    expect(js).toContain('root.style.setProperty("--imagyn-trust-seal-color", look.sealColor)');
    expect(css).toMatch(/\.imagyn-trust-seal__disc \{\s*fill: var\(--imagyn-trust-seal-color, #000000\)/);
  });
});

describe("app settings and Theme Editor precedence", () => {
  it("emits a look setting only when the merchant changed it from the block default", () => {
    for (const [id, attribute, defaultValue] of [
      ["design", "data-design", "'pill'"],
      ["style", "data-badge-style", "'outline'"],
      ["size", "data-size", "'standard'"],
      ["star_style", "data-star-style", "'filled'"],
      ["alignment", "data-alignment", "'left'"],
    ]) {
      expect(liquid).toContain(`{% if block.settings.${id} != ${defaultValue} %}${attribute}=`);
      expect(setting(id).default).toBe(defaultValue.replace(/'/g, ""));
    }
    expect(liquid).toContain("{% if block.settings.show_certification != true %}data-show-certification=\"false\"{% endif %}");
  });

  it("uses the app's saved settings as the base and an emitted Theme Editor value on top", () => {
    expect(js).toContain("var look = resolveLook(root, data.customization && data.customization.trustBadge);");
    expect(js).toMatch(/if \(explicit === null \|\| explicit === ""\) \{\s*look\[key\] = base;/);
  });

  it("puts the look on the button the stylesheet styles", () => {
    expect(js).toMatch(/imagyn-trust-badge" data-imagyn-trust-badge-trigger aria-haspopup="dialog"' \+\s*attributes/);
  });

  it("paints Filled with a resolved ink, never the currentColor default", () => {
    expect(js).toContain('root.style.setProperty(\n      "--imagyn-trust-ink"');
    expect(css).toMatch(/\.imagyn-trust-badge\[data-badge-style="filled"\] \{\s*background: var\(--imagyn-trust-ink, #1e1f1c\)/);
    expect(css).not.toContain("background: var(--imagyn-color-text, currentColor)");
  });
});

describe("the details panel", () => {
  it("states what each check requires and marks status by shape", () => {
    expect(js).toContain("imagyn-trust-modal__pillar-criterion");
    expect(js).toContain("(met ? PILLAR_MET_ICON : PILLAR_OPEN_ICON)");
  });

  it("gives video controls and escapes media URLs", () => {
    expect(js).toContain("controls preload=\"metadata\"");
    expect(js).toContain("escapeHtml(item.url)");
  });
});

// Found 2026-12-12: trust-badge.js held ImagynShared.renderHistogram in a variable and called it
// bare, and the histogram read `this.renderStars` — so opening the Trust Badge threw and its
// details panel never rendered on any live store. Neither half may come back.
describe("the details panel can open", () => {
  it("the shared histogram never depends on its receiver", () => {
    const shared = readFileSync(join(process.cwd(), "extensions", "imagyn-review-widgets", "assets", "imagyn-appearance.js"), "utf8");
    expect(shared).not.toMatch(/\bthis\.\w+\(/);
  });

  it("the badge calls the histogram through ImagynShared", () => {
    expect(js).not.toContain("var renderHistogram = window.ImagynShared.renderHistogram;");
    expect(js).toContain("return window.ImagynShared.renderHistogram(ratingCounts, options);");
  });
});
