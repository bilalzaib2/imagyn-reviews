// Deep links into the Shopify theme editor that add one of this app's blocks or turn on one of
// its app embeds.
//
// The link is App Bridge's `shopify://admin/...` form, opened with target="_top": the Shopify
// admin itself navigates, inside its own session. The previous route-based link
// (/app/widgets/add-to-theme) was fetched by React Router as client-side data and answered with
// a top-level redirect, which Shopify's library expresses as a 401 with a reauthorize header for
// a fetch request — React Router then rendered "401 Unauthorized" inside the admin.
// Docs: https://shopify.dev/docs/api/app-home/apis/user-interface-and-interactions/navigation-api

export type ThemeBlockKind = "section" | "embed";

export const THEME_BLOCKS: Record<string, { template: "product" | "collection" | "index"; kind: ThemeBlockKind }> = {
  star_rating: { template: "product", kind: "section" },
  rating_badge: { template: "product", kind: "section" },
  ai_review_summary: { template: "product", kind: "section" },
  collection_rating_badges: { template: "collection", kind: "embed" },
  review_carousel: { template: "index", kind: "section" },
  video_reviews_carousel: { template: "index", kind: "section" },
  store_reviews: { template: "index", kind: "section" },
  store_ai_summary: { template: "index", kind: "section" },
  floating_reviews: { template: "index", kind: "embed" },
  trust_badge: { template: "product", kind: "section" },
};

/** The theme-editor query for a block, or null for a handle this app does not ship. */
export function themeEditorQuery(handle: string, apiKey: string): URLSearchParams | null {
  const block = THEME_BLOCKS[handle];
  if (!block || !apiKey) return null;

  const params = new URLSearchParams({ template: block.template });
  if (block.kind === "embed") {
    params.set("context", "apps");
    params.set("activateAppId", `${apiKey}/${handle}`);
  } else {
    params.set("addAppBlockId", `${apiKey}/${handle}`);
    params.set("target", "newAppsSection");
  }
  return params;
}

/** App Bridge admin link to the theme editor with the block added, or null. Open with target="_top". */
export function themeEditorHref(handle: string, apiKey: string): string | null {
  const query = themeEditorQuery(handle, apiKey);
  return query ? `shopify://admin/themes/current/editor?${query.toString()}` : null;
}
