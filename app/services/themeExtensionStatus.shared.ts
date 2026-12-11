// Is our storefront widget actually on the merchant's published theme?
//
// WHY THIS IS NOT A SERVER CHECK, AND WHY THERE IS NO read_themes SCOPE
//
// The obvious route is to read `config/settings_data.json` from the published theme and look
// for our block. That needs the `read_themes` scope, and adding a scope forces every existing
// merchant to re-authorize before the app works again.
//
// App Bridge exposes `shopify.app.extensions()`, which reports activation status for this
// app's theme app extension blocks on the published theme and needs **no additional scopes**.
// Its one limitation — the data is only available while the app is open in the admin — is
// irrelevant here, because the only place the answer is shown is a screen the merchant is
// looking at.
//
// Status values are Shopify's own:
//   active       the block or embed is present in a theme
//   available    it exists but is not currently active
//   unavailable  it exists but is disabled, e.g. by an `available_if` condition
//
// Anything we cannot read becomes "unknown", never "not installed". Telling a merchant their
// widget is missing when we simply could not look is worse than saying nothing: they would go
// and re-add a block that is already there.

/** Shopify's ActivationStatus, plus our own "we could not find out". */
export type ThemeBlockStatus = "active" | "available" | "unavailable" | "unknown";

interface ThemeActivation {
  handle?: unknown;
  name?: unknown;
  target?: unknown;
  status?: unknown;
}

interface ExtensionInfo {
  handle?: unknown;
  type?: unknown;
  activations?: unknown;
}

export interface ThemeBlockSummary {
  status: ThemeBlockStatus;
  /** Display names of blocks currently in the theme. */
  active: string[];
  /** Display names of blocks that exist but are not in the theme. */
  inactive: string[];
}

const KNOWN_STATUSES = new Set(["active", "available", "unavailable"]);

function activationsOf(extension: ExtensionInfo): ThemeActivation[] {
  return Array.isArray(extension.activations) ? (extension.activations as ThemeActivation[]) : [];
}

function nameOf(activation: ThemeActivation, index: number): string {
  if (typeof activation.name === "string" && activation.name.trim()) return activation.name.trim();
  if (typeof activation.handle === "string" && activation.handle.trim()) return activation.handle.trim();
  return `Block ${index + 1}`;
}

/**
 * Reduces `shopify.app.extensions()` output to one answer about the storefront widget.
 *
 * Deliberately tolerant of the input: this comes from a platform API whose shape has already
 * changed once across App Bridge versions, and a thrown TypeError on a dashboard because a
 * field was renamed would be a far worse outcome than "unknown".
 */
export function summariseThemeBlocks(extensions: unknown): ThemeBlockSummary {
  if (!Array.isArray(extensions)) {
    return { status: "unknown", active: [], inactive: [] };
  }

  const themeExtensions = (extensions as ExtensionInfo[]).filter(
    (extension) => typeof extension === "object" && extension !== null && extension.type === "theme_app_extension",
  );

  const blocks = themeExtensions.flatMap((extension) =>
    activationsOf(extension).filter(
      (activation) =>
        // The null guard is load-bearing: a null entry in the array makes `activation.status`
        // throw, and a TypeError here would take down the whole dashboard.
        typeof activation === "object" &&
        activation !== null &&
        typeof activation.status === "string" &&
        KNOWN_STATUSES.has(activation.status),
    ),
  );

  // No theme extension reported at all. That is not evidence of absence — an older App Bridge
  // returns nothing here — so it stays unknown.
  if (blocks.length === 0) {
    return { status: "unknown", active: [], inactive: [] };
  }

  const active = blocks.filter((block) => block.status === "active").map(nameOf);
  const inactive = blocks.filter((block) => block.status !== "active").map(nameOf);

  // One active block is enough for reviews to appear, so the summary leads with the best
  // state any block achieved rather than the worst.
  const status: ThemeBlockStatus = active.length > 0
    ? "active"
    : blocks.some((block) => block.status === "available")
      ? "available"
      : "unavailable";

  return { status, active, inactive };
}

/** Merchant-facing wording. Never claims installation that was not observed. */
export function themeBlockStatusLabel(status: ThemeBlockStatus): string {
  switch (status) {
    case "active":
      return "Live on your theme";
    case "available":
      return "Not added to your theme yet";
    case "unavailable":
      return "Disabled in your theme";
    default:
      return "Theme status unavailable";
  }
}

// ---------------------------------------------------------------------------------------------
// Per block. The same `shopify.app.extensions()` data, kept per block handle (the Liquid file
// name, e.g. "star_rating") with where each one is placed on the published theme, so every
// Widgets card can state its own status and its pages instead of one summary for all ten.

export interface ThemeBlockPlacement {
  status: ThemeBlockStatus;
  /** Merchant-facing place names from the nested activations, e.g. "Product pages". */
  placements: string[];
}

const TEMPLATE_LABEL: Record<string, string> = {
  product: "Product pages",
  index: "Home page",
  collection: "Collection pages",
  "list-collections": "Collections list",
  page: "Pages",
  blog: "Blog",
  article: "Blog posts",
  cart: "Cart",
  search: "Search results",
  "404": "Not found page",
  password: "Password page",
};

/** Where a block is placed, in the merchant's words. Shopify documents template paths
 *  ("templates/product.json"); live stores return section-instance ids such as
 *  "template--product/main/<block>" or "template--17845043125891491d9/<block>" (seen on
 *  Verve Online, 2026-12-12). A target that names no recognisable template becomes "Other
 *  pages" rather than showing a merchant an internal id. */
export function placementLabel(target: string): string {
  const template = target.match(/^templates\/([^/.]+)(?:\.([^/]+))?\.json$/);
  if (template) {
    const base = TEMPLATE_LABEL[template[1]] ?? template[1].replace(/-/g, " ");
    return template[2] ? `${base} (${template[2]})` : base;
  }
  const instance = target.match(/^template--([a-z][a-z0-9-]*)(?:\/|__|$)/i);
  if (instance && TEMPLATE_LABEL[instance[1].toLowerCase()]) return TEMPLATE_LABEL[instance[1].toLowerCase()];
  const group = target.match(/^sections\/([^/]+)-group\.json$/) ?? target.match(/^sections--[^_]*__([a-z]+)-group/i);
  if (group) return group[1].charAt(0).toUpperCase() + group[1].slice(1);
  if (/footer/i.test(target)) return "Footer";
  if (/header/i.test(target)) return "Header";
  return "Other pages";
}

export function themeBlockStatuses(extensions: unknown): Record<string, ThemeBlockPlacement> {
  const result: Record<string, ThemeBlockPlacement> = {};
  if (!Array.isArray(extensions)) return result;

  for (const extension of extensions as ExtensionInfo[]) {
    if (typeof extension !== "object" || extension === null || extension.type !== "theme_app_extension") continue;
    for (const block of activationsOf(extension)) {
      if (typeof block !== "object" || block === null || typeof block.handle !== "string") continue;
      if (typeof block.status !== "string" || !KNOWN_STATUSES.has(block.status)) continue;

      const nested = Array.isArray((block as { activations?: unknown }).activations)
        ? ((block as { activations: unknown[] }).activations as Array<{ target?: unknown }>)
        : [];
      // An app embed (target "body"/"head") is on every page and has no template placements.
      const placements =
        block.target === "body" || block.target === "head"
          ? block.status === "active"
            ? ["Every page"]
            : []
          : Array.from(
              new Set(
                nested.flatMap((entry) =>
                  entry && typeof entry.target === "string" ? [placementLabel(entry.target)] : [],
                ),
              ),
            );

      result[block.handle] = { status: block.status as ThemeBlockStatus, placements };
    }
  }
  return result;
}
