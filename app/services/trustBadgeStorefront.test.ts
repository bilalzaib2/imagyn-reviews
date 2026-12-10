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

describe("the seal design", () => {
  it("is a choice in the Theme Editor, defaulting to the existing pill", () => {
    // Defaulting to the pill keeps every block already placed on a live store looking exactly
    // as it did; a merchant opts into the seal.
    expect(setting("design").options.map((option: { value: string }) => option.value)).toEqual(["pill", "seal"]);
    expect(setting("design").default).toBe("pill");
    expect(liquid).toContain('data-design="{{ block.settings.design | escape }}"');
  });

  it("only says Certified by Imagyn while the store is certified and the indicator is on", () => {
    expect(js).toMatch(/renderSeal\(trust, isCertified && showCertification, attributes\)/);
    expect(js).toMatch(/var subline = certified \? "Certified by Imagyn" : rating \+ " · " \+ countLabel/);
  });

  it("is never shown without verified reviews, or while certification is paused", () => {
    // The seal goes through the same early return as the pill.
    const guard = js.indexOf("trust.paused || trust.verifiedReviewCount === 0");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(js.indexOf('root.getAttribute("data-design") === "seal"'));
  });

  it("keeps its visible words in the accessible name and hides only the drawing and glyphs", () => {
    expect(js).not.toMatch(/imagyn-trust-seal"[^>]*aria-label/);
    expect(js).toMatch(/<svg class="imagyn-trust-seal__mark"[^>]*aria-hidden="true"/);
    expect(js).toMatch(/imagyn-trust-seal__stars" aria-hidden="true"/);
    // The spoken rating uses the shared visually-hidden utility, so the block must load it.
    expect(js).toContain('imagyn-visually-hidden">');
    expect(liquid).toContain("'imagyn-utilities.css' | asset_url | stylesheet_tag");
  });

  it("takes its disc colour from the block's Seal color setting", () => {
    expect(setting("seal_color").type).toBe("color");
    expect(liquid).toContain("--imagyn-trust-seal-color: {{ block.settings.seal_color | escape }}");
    expect(css).toMatch(/\.imagyn-trust-seal__disc \{\s*fill: var\(--imagyn-trust-seal-color, #1f3a34\)/);
  });
});

describe("the look settings reach the badge", () => {
  it("copies Badge style, Badge size and Star style from the wrapper onto the button", () => {
    // They are emitted on the wrapper but styled on the button; before this, none matched.
    expect(js).toContain('["data-badge-style", "data-size", "data-star-style"]');
    expect(js).toMatch(/imagyn-trust-badge" data-imagyn-trust-badge-trigger aria-haspopup="dialog"' \+\s*attributes/);
  });

  it("paints Filled with a resolved ink, never the currentColor default", () => {
    // --imagyn-color-text defaults to currentColor, which the filled rule turns white.
    expect(js).toContain('root.style.setProperty(\n      "--imagyn-trust-ink"');
    expect(css).toMatch(/\.imagyn-trust-badge\[data-badge-style="filled"\] \{\s*background: var\(--imagyn-trust-ink, #1e1f1c\)/);
    expect(css).toMatch(/\.imagyn-trust-seal\[data-badge-style="filled"\] \{\s*background: var\(--imagyn-trust-ink, #1e1f1c\)/);
    expect(css).not.toMatch(/background: var\(--imagyn-color-text, currentColor\);\s*color: var\(--imagyn-color-surface/);
  });
});
