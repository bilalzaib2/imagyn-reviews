// Shopify Admin always loads this app's iframe with Shopify context in the URL (shop, host,
// embedded=1, id_token). A request for a public sign-in page that arrives *framed*
// (Sec-Fetch-Dest: iframe) without any of those is a broken in-admin navigation — on
// 2026-12-11 a 401 from a data-fetched route was followed by the iframe loading a bare "/" —
// not a merchant choosing to sign in. Rendering the sign-in form there showed the public login
// screen inside an authenticated admin, and the form could not work anyway: Shopify's OAuth
// pages refuse to load in an iframe.
//
// Presentation only. Nothing here authenticates or skips authentication: a request with
// Shopify context still goes through the SDK exactly as before, and a browser that omits
// Sec-Fetch-Dest (older engines) keeps today's behaviour.

/** Query parameters the Shopify SDK treats as authoritative embedded context. */
export const SHOPIFY_CONTEXT_PARAMS = ["shop", "host", "embedded", "id_token"] as const;

export function hasShopifyContext(url: URL): boolean {
  return (
    Boolean(url.searchParams.get("shop")) ||
    Boolean(url.searchParams.get("host")) ||
    url.searchParams.get("embedded") === "1" ||
    Boolean(url.searchParams.get("id_token"))
  );
}

/** A framed document request with no Shopify context: show recovery, not the sign-in form. */
export function isFramedWithoutShopifyContext(request: Request): boolean {
  return request.headers.get("sec-fetch-dest") === "iframe" && !hasShopifyContext(new URL(request.url));
}
