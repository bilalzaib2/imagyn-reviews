// Syncs the merchant's own brand logo from Shopify, so a brand-new install's review emails are
// branded with their real logo without the merchant uploading anything.
//
// WHY THIS EXISTS
//
// Before this, the only logo an email could use was one the merchant uploaded in Email Studio
// (Store.emailLogoUrl) or set per-template. A store that had never opened Email Studio sent a
// text-only header — which is exactly what makes a first review request look generic and
// unbranded next to a competitor's. Shopify already holds a brand logo for most stores
// (Settings → Brand), so the branded default is available for free; it just was not being read.
//
// FALLBACK, NEVER AN OVERRIDE
//
// A merchant's explicit choice always wins. Precedence lives in one place,
// emailBranding.shared.ts's resolveEmailLogo:
//
//   1. the template's own custom logo  (logoSource === "custom")
//   2. the store's shared Email Studio logo
//   3. THIS — the Shopify brand logo
//   4. nothing, and the renderer shows the text brand header
//
// So uploading a logo, or explicitly overriding per template, is never second-guessed, and a
// merchant who deliberately removed their logo does not get Shopify's silently reinstated at
// tier 2 — only at tier 3, where nothing else was ever configured.
//
// WHY IT IS CACHED WITH A TTL
//
// Same reason shopContactEmail.server.ts caches: the reminder sweep
// (reviewRequestScheduler.server.ts) runs with no Shopify Admin session at all, so the value
// must be persisted to be usable there. Unlike isDevelopmentStore, which never changes, a
// merchant can replace their logo at any time, so a stored copy goes stale and is re-synced on
// an authenticated page load once older than the TTL.
import { setShopBrandLogo } from "./store.server";

/** How long a synced brand logo is trusted before being re-fetched. Matches the contact-email
 *  TTL — both are merchant-editable Shopify settings with the same staleness profile. */
export const SHOP_BRAND_LOGO_TTL_MS = 24 * 60 * 60 * 1000;

// WHERE THE LOGO COMES FROM — VERIFIED 2026-12-17
//
// Shopify's ADMIN GraphQL API has no `shop.brand` field (checked 2026-11-08, which is why this
// sync was switched off). The STOREFRONT API has it, and Shopify serves it without any access
// token at all — tokenless Storefront access — so reading it needs no new scope and no
// re-authorization. Checked live: a published store answers `shop { brand { logo } }`; a store
// still behind its launch password answers "Online Store channel is locked", which is treated
// as "nothing to read yet", never as "the merchant removed their logo".
//
// The logo is the one merchants set in Settings → Brand. A logo uploaded only to a theme's
// header lives in the theme's settings, which this app cannot read without read_themes; such a
// store keeps the text header until it uploads a logo in Email Studio.

/**
 * Validates a URL for use as an email `<img src>`.
 *
 * Shopify is a trusted source, but "trusted" is not "skip validation at a rendering boundary".
 * HTTPS only: an email client loading an http:// image either blocks it or triggers a mixed
 * content warning, and a javascript:/data: value has no business reaching an img src at all.
 * Length-capped so a pathological value cannot bloat every email body.
 */
export function isUsableLogoUrl(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  // Also rejects any whitespace or quote that could break out of the attribute, since a valid
  // absolute https URL cannot contain them unencoded.
  return parsed.protocol === "https:" && !/["'<>\s]/.test(trimmed);
}

const STOREFRONT_API_VERSION = "2026-10";

const BRAND_LOGO_QUERY = `#graphql
  query ShopBrandLogo {
    shop {
      brand {
        logo { image { url } }
        squareLogo { image { url } }
      }
    }
  }`;

type BrandLogoResponse = {
  data?: { shop?: { brand?: { logo?: { image?: { url?: string } | null } | null; squareLogo?: { image?: { url?: string } | null } | null } | null } };
  errors?: Array<{ message?: string }>;
};

/** The store is still behind its launch password, so its storefront answers nothing yet. */
export class StorefrontLockedError extends Error {}

/**
 * The store's brand logo from Shopify (Settings → Brand), or null when it has none.
 *
 * Throws when Shopify could not be asked, including StorefrontLockedError for a store still
 * behind its password, so the caller can tell "no logo" from "could not find out".
 */
export async function fetchShopBrandLogo(shopDomain: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const response = await fetchImpl(`https://${shopDomain}/api/${STOREFRONT_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: BRAND_LOGO_QUERY }),
  });
  const body = (await response.json()) as BrandLogoResponse;

  if (body.errors?.length) {
    const message = body.errors.map((error) => error.message ?? "").join(" ");
    if (/locked/i.test(message)) throw new StorefrontLockedError(message);
    throw new Error(message || "Shopify returned an error for the brand logo.");
  }

  const brand = body.data?.shop?.brand;
  const url = brand?.logo?.image?.url ?? brand?.squareLogo?.image?.url ?? null;
  return isUsableLogoUrl(url) ? url : null;
}

/** Whether a Shopify-sourced brand logo can be read at all. */
export const SHOP_BRAND_LOGO_AVAILABLE = true;

/**
 * Ensures the store's cached brand logo is present and fresh, returning the usable value.
 *
 * Mirrors ensureShopContactEmail exactly, including its failure posture: a Shopify API error
 * degrades to the previously stored value and is never allowed to break the page load. An email
 * going out with a text header is a far better outcome than a merchant unable to open the app
 * because Shopify was throttling.
 */
export async function ensureShopBrandLogo(
  store: { id: string; domain: string | null; shopBrandLogoUrl: string | null; shopBrandLogoSyncedAt: Date | null },
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const stored = isUsableLogoUrl(store.shopBrandLogoUrl) ? store.shopBrandLogoUrl : null;
  if (!store.domain) return stored;

  const isFresh =
    store.shopBrandLogoSyncedAt !== null &&
    now.getTime() - store.shopBrandLogoSyncedAt.getTime() < SHOP_BRAND_LOGO_TTL_MS;

  if (isFresh) return stored;

  let fetched: string | null;
  try {
    fetched = await fetchShopBrandLogo(store.domain, fetchImpl);
  } catch (error) {
    // A store behind its launch password has nothing to read yet. Its stored value is kept and
    // the TTL advanced, so it is asked again tomorrow rather than on every page load.
    if (error instanceof StorefrontLockedError) {
      await setShopBrandLogo(store.id, stored, now);
      return stored;
    }
    // Degrade to whatever is stored rather than clearing a good value on a transient failure.
    // Deliberately not persisted, so the next load retries instead of waiting out the TTL.
    return stored;
  }

  // Persisted even when null, so a merchant who removed their Shopify logo stops having the
  // stale one used, and so the TTL actually advances rather than re-querying on every load.
  await setShopBrandLogo(store.id, fetched, now);
  return fetched;
}
