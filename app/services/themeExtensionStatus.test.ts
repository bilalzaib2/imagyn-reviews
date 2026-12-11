// Interpreting shopify.app.extensions() into one honest answer about the storefront widget.
//
// The rule being protected: we may never tell a merchant their widget is missing when we
// simply could not look. They would go and re-add a block that is already there, and trust
// the next status we show them less.
import { describe, expect, it } from "vitest";
import { placementLabel, summariseThemeBlocks, themeBlockStatuses, themeBlockStatusLabel } from "./themeExtensionStatus.shared";

const themeExt = (...activations: Array<{ status: string; name?: string; handle?: string }>) => [
  { handle: "imagyn-reviews", type: "theme_app_extension", activations },
];

describe("reading the published theme", () => {
  it("reports active when a block is in the theme", () => {
    const summary = summariseThemeBlocks(themeExt({ status: "active", name: "Review Widget" }));
    expect(summary.status).toBe("active");
    expect(summary.active).toEqual(["Review Widget"]);
  });

  it("reports available when a block exists but was never added", () => {
    const summary = summariseThemeBlocks(themeExt({ status: "available", name: "Review Widget" }));
    expect(summary.status).toBe("available");
    expect(summary.inactive).toEqual(["Review Widget"]);
  });

  it("reports unavailable when a block is disabled in the theme", () => {
    const summary = summariseThemeBlocks(themeExt({ status: "unavailable", name: "Star Badge" }));
    expect(summary.status).toBe("unavailable");
  });

  it("leads with the best state, because one live block is enough to show reviews", () => {
    const summary = summariseThemeBlocks(
      themeExt({ status: "available", name: "Star Badge" }, { status: "active", name: "Review Widget" }),
    );
    expect(summary.status).toBe("active");
    expect(summary.active).toEqual(["Review Widget"]);
    expect(summary.inactive).toEqual(["Star Badge"]);
  });

  it("ignores UI extensions, which say nothing about the storefront", () => {
    const summary = summariseThemeBlocks([
      { handle: "checkout-thing", type: "ui_extension", activations: [{ target: "purchase.thank-you.block.render" }] },
    ]);
    expect(summary.status).toBe("unknown");
  });
});

describe("never claims absence it did not observe", () => {
  it.each([
    ["undefined", undefined],
    ["null", null],
    ["an empty array", []],
    ["a string", "nope"],
    ["an object", { extensions: [] }],
    ["a theme extension with no activations", [{ handle: "x", type: "theme_app_extension" }]],
    ["activations that are not an array", [{ handle: "x", type: "theme_app_extension", activations: "broken" }]],
    ["an unrecognised status value", themeExt({ status: "something_new", name: "Review Widget" })],
  ])("returns unknown for %s", (_label, input) => {
    expect(summariseThemeBlocks(input).status).toBe("unknown");
  });

  it("does not throw on a shape the platform changed under us", () => {
    // App Bridge has already renamed fields here once across versions. A TypeError on the
    // dashboard would be far worse than an unknown status.
    expect(() => summariseThemeBlocks([{ type: "theme_app_extension", activations: [null, 5, {}] }])).not.toThrow();
  });

  it("falls back to the handle, then to a positional name, rather than rendering undefined", () => {
    const byHandle = summariseThemeBlocks(themeExt({ status: "active", handle: "review-widget" }));
    expect(byHandle.active).toEqual(["review-widget"]);

    const positional = summariseThemeBlocks(themeExt({ status: "active" }));
    expect(positional.active).toEqual(["Block 1"]);
  });
});

describe("the wording shown to a merchant", () => {
  it.each([
    ["active", "Live on your theme"],
    ["available", "Not added to your theme yet"],
    ["unavailable", "Disabled in your theme"],
    ["unknown", "Theme status unavailable"],
  ] as const)("%s reads as %s", (status, expected) => {
    expect(themeBlockStatusLabel(status)).toBe(expected);
  });

  it("never says installed or live unless the block really is active", () => {
    for (const status of ["available", "unavailable", "unknown"] as const) {
      expect(themeBlockStatusLabel(status)).not.toMatch(/\blive\b|\binstalled\b/i);
    }
  });
});

// One status per Widgets card, with where it is placed (themeBlockStatuses).
describe("themeBlockStatuses", () => {
  const extensions = [
    {
      handle: "imagyn-review-widgets",
      type: "theme_app_extension",
      activations: [
        {
          handle: "star_rating",
          name: "Imagyn Reviews",
          target: "section",
          status: "active",
          activations: [
            { target: "templates/product.json", themeId: "1" },
            { target: "templates/product.gift-card.json", themeId: "1" },
          ],
        },
        { handle: "review_carousel", name: "Review Carousel", target: "section", status: "available", activations: [] },
        { handle: "floating_reviews", name: "Floating Reviews", target: "body", status: "active", activations: [] },
        { handle: "trust_badge", name: "Trust Badge", target: "section", status: "active", activations: [{ target: "sections/footer-group.json" }] },
        null,
        { handle: "broken", status: "weird" },
      ],
    },
    { handle: "admin-block", type: "ui_extension", activations: [{ target: "admin.customer-details.block.render" }] },
  ];

  it("reports each block's own status and the pages it is on", () => {
    const statuses = themeBlockStatuses(extensions);
    expect(statuses.star_rating).toEqual({ status: "active", placements: ["Product pages", "Product pages (gift-card)"] });
    expect(statuses.review_carousel).toEqual({ status: "available", placements: [] });
    expect(statuses.trust_badge.placements).toEqual(["Footer"]);
  });

  it("describes an active app embed as on every page", () => {
    expect(themeBlockStatuses(extensions).floating_reviews).toEqual({ status: "active", placements: ["Every page"] });
  });

  it("ignores UI extensions, null entries and unknown statuses rather than throwing", () => {
    const statuses = themeBlockStatuses(extensions);
    expect(Object.keys(statuses).sort()).toEqual(["floating_reviews", "review_carousel", "star_rating", "trust_badge"]);
    expect(themeBlockStatuses(undefined)).toEqual({});
  });

  it("names templates and section groups", () => {
    expect(placementLabel("templates/index.json")).toBe("Home page");
    expect(placementLabel("templates/collection.json")).toBe("Collection pages");
    expect(placementLabel("sections/header-group.json")).toBe("Header");
    expect(placementLabel("templates/page.about-us.json")).toBe("Pages (about-us)");
  });

  // The form live stores actually return (Verve Online, 2026-12-12).
  it("names the section-instance ids a live theme returns, and never shows a raw id", () => {
    expect(placementLabel("template--product/main/imagyn_reviews_star_rating_pq8x")).toBe("Product pages");
    expect(placementLabel("template--index/17889425936ddc54c9/imagyn_reviews_review_carousel")).toBe("Home page");
    expect(placementLabel("template--17845043125891491d9/imagyn_reviews_rating_badge")).toBe("Other pages");
  });
});
