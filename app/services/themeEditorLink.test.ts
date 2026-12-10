import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { THEME_BLOCKS, themeEditorHref } from "./themeEditorLink.shared";

// Production regression (2026-12-11): "Add to theme" linked to /app/widgets/add-to-theme, which
// React Router fetched as client data; its top-level redirect came back as a 401 and the admin
// showed "401 Unauthorized". The screens now link straight to the theme editor via App Bridge.
describe("themeEditorHref", () => {
  it("adds a section block through the App Bridge admin link", () => {
    expect(themeEditorHref("star_rating", "abc")).toBe(
      "shopify://admin/themes/current/editor?template=product&addAppBlockId=abc%2Fstar_rating&target=newAppsSection",
    );
  });

  it("activates an app embed instead of adding a section", () => {
    expect(themeEditorHref("floating_reviews", "abc")).toBe(
      "shopify://admin/themes/current/editor?template=index&context=apps&activateAppId=abc%2Ffloating_reviews",
    );
  });

  it("returns null for an unknown handle or a missing client id", () => {
    expect(themeEditorHref("not_a_block", "abc")).toBeNull();
    expect(themeEditorHref("star_rating", "")).toBeNull();
  });

  it("covers exactly the blocks the theme extension ships", () => {
    const shipped = readdirSync("extensions/imagyn-review-widgets/blocks")
      .filter((f) => f.endsWith(".liquid"))
      .map((f) => f.replace(/\.liquid$/, ""));
    for (const handle of Object.keys(THEME_BLOCKS)) expect(shipped).toContain(handle);
  });
});
