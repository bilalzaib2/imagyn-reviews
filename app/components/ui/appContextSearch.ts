// The part of the current query string that belongs to Shopify, not to the page.
//
// An embedded app's URL carries two kinds of parameter: the ones Shopify Admin puts there to
// identify the session (host, shop, id_token and friends), which every in-app link has to keep,
// and the ones a screen uses for its own state (status=PENDING on Reviews, range=all on
// Analytics), which must stay on that screen.
//
// The rebuilt screens built every cross-screen link as `${path}${location.search}`, carrying
// both. In the real admin on Verve Online that took Reviews' status=PENDING to Requests — where
// no request has that status, so a store with 55 requests showed "No requests yet" — and took
// Analytics' range=all into Settings. Links between screens now carry only this.
//
// An allow-list, not a deny-list: a screen adding a new filter parameter later must not leak
// again just because nobody remembered to add it here.

/** Shopify Admin's own parameters on an embedded app's URL. */
export const SHOPIFY_CONTEXT_PARAMS = [
  "embedded",
  "host",
  "shop",
  "hmac",
  "id_token",
  "session",
  "timestamp",
  "locale",
  "admin_theme",
] as const;

/** `?embedded=1&host=…` — Shopify's parameters from `search`, in their original order. Empty
 *  string when there are none, so it can be appended to a path unconditionally. */
export function appContextSearch(search: string): string {
  const current = new URLSearchParams(search);
  const kept = new URLSearchParams();

  for (const [key, value] of current) {
    if ((SHOPIFY_CONTEXT_PARAMS as readonly string[]).includes(key)) kept.append(key, value);
  }

  const query = kept.toString();
  return query ? `?${query}` : "";
}
