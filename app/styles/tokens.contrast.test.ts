// Holds the palette to the contrast ratios design-system.css claims for it.
//
// The numbers quoted in that file's comments are only true for the values that were there
// when the comment was written. This reads the real custom properties and recomputes each
// ratio, so nudging a colour a shade lighter fails here instead of shipping a secondary text
// colour that has quietly slipped under WCAG AA.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./design-system.css", import.meta.url)), "utf8");

function token(name: string): string {
  const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  if (!match) throw new Error(`${name} is not defined as a 6-digit hex in design-system.css`);
  return match[1];
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(token(foreground)), luminance(token(background))].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const TEXT_AA = 4.5;
const NON_TEXT_AA = 3;

const LIGHT_SURFACES = ["--color-surface", "--color-background", "--color-surface-muted"];

describe("product UI palette", () => {
  it.each(LIGHT_SURFACES)("primary and secondary text clear AA on %s", (surface) => {
    expect(contrast("--color-text", surface)).toBeGreaterThanOrEqual(TEXT_AA);
    expect(contrast("--color-text-muted", surface)).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it.each([...LIGHT_SURFACES, "--color-brand-soft"])("forest green is usable as text on %s", (surface) => {
    expect(contrast("--color-brand", surface)).toBeGreaterThanOrEqual(TEXT_AA);
    expect(contrast("--color-brand-strong", surface)).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it("secondary text stays readable on the soft green tint", () => {
    expect(contrast("--color-text-muted", "--color-brand-soft")).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it("a form control's border can be seen against the surface it sits on", () => {
    expect(contrast("--color-border-control", "--color-surface")).toBeGreaterThanOrEqual(NON_TEXT_AA);
  });
});

// A status badge is a 12%% tint of its own hue, with that hue's text on top. The fill value
// and the text value cannot be the same colour at that size, which is what this measures.
describe("status badges", () => {
  /** The 12%-of-hue-on-white mix the badge backgrounds are drawn with. */
  function tintOf(hue: string): number {
    const hex = token(hue);
    const mixed = [1, 3, 5].map((start) => {
      const channel = parseInt(hex.slice(start, start + 2), 16);
      return Math.round(channel * 0.12 + 255 * 0.88);
    });
    return luminance(`#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`);
  }

  function onTint(text: string, hue: string): number {
    const [lighter, darker] = [luminance(token(text)), tintOf(hue)].sort((a, b) => b - a);
    return (lighter + 0.05) / (darker + 0.05);
  }

  // Found by axe on the rebuilt Requests workspace: the "Failed" badge measured 4.44:1, just
  // under what a 12px label needs, because the fill red was being used as the label colour.
  it("the danger badge's label clears AA on its own tint", () => {
    expect(onTint("--color-danger-strong", "--color-danger")).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it("and the fill red on its own tint is why that second token exists", () => {
    expect(onTint("--color-danger", "--color-danger")).toBeLessThan(TEXT_AA);
  });

  // The amber failed the same way and for the same reason, and was never caught by axe: a
  // page only gets scanned for the badges it happens to be showing, and no warning badge was
  // on any page that had been looked at.
  it("the warning badge's label clears AA on its own tint", () => {
    expect(onTint("--color-warning-strong", "--color-warning")).toBeGreaterThanOrEqual(TEXT_AA);
  });

  it.each([
    ["--color-success", "--color-success"],
    ["--color-info", "--color-info"],
  ])("%s needs no second token: it already clears AA on its own tint", (text, hue) => {
    expect(onTint(text, hue)).toBeGreaterThanOrEqual(TEXT_AA);
  });
});

describe("star ratings", () => {
  it.each([...LIGHT_SURFACES, "--color-brand-soft"])("a filled star is distinguishable on %s", (surface) => {
    expect(contrast("--color-star", surface)).toBeGreaterThanOrEqual(NON_TEXT_AA);
  });

  it.each(LIGHT_SURFACES)("an unfilled star's outline is distinguishable on %s", (surface) => {
    expect(contrast("--color-star-empty", surface)).toBeGreaterThanOrEqual(NON_TEXT_AA);
  });

  it.each(["--color-brand", "--art-forest"])("the gold star is distinguishable on %s", (ground) => {
    expect(contrast("--color-star-on-forest", ground)).toBeGreaterThanOrEqual(NON_TEXT_AA);
  });

  // The reason --color-star exists at all. If someone "simplifies" the palette by pointing
  // the light-surface star at the gold, this is the test that says why not.
  it("the palette's muted gold is NOT used on white, where it cannot be seen", () => {
    expect(contrast("--art-gold", "--color-surface")).toBeLessThan(NON_TEXT_AA);
    expect(token("--color-star")).not.toBe(token("--art-gold"));
  });
});

describe("artwork palette", () => {
  it.each(["--art-mint", "--art-fresh-mint", "--art-ivory", "--art-gold"])(
    "%s carries text on a forest ground",
    (foreground) => {
      expect(contrast(foreground, "--art-forest")).toBeGreaterThanOrEqual(TEXT_AA);
    },
  );

  it.each(["--art-fog", "--art-pale-green", "--art-ivory"])("forest carries text on %s", (ground) => {
    expect(contrast("--art-forest", ground)).toBeGreaterThanOrEqual(TEXT_AA);
  });

  // Documented as fills-only. Recorded as a test so the restriction is a fact about the
  // palette rather than a sentence someone has to remember.
  it.each(["--art-sage", "--art-fresh-mint", "--art-gold"])("%s is too light to be text on white", (foreground) => {
    expect(contrast(foreground, "--color-surface")).toBeLessThan(TEXT_AA);
  });
});
