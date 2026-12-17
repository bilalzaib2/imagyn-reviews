// Shopify brand-logo sync.
//
// Two things matter here and both are security- or correctness-shaped rather than cosmetic:
//
//  1. The URL ends up inside an email `<img src>`, so validation happens at that boundary even
//     though Shopify is a trusted source. "Trusted" is not "skip validation".
//  2. A Shopify API failure must degrade to the stored value and never break a page load — the
//     sync is fire-and-forget from app.tsx's loader, which every /app/* screen goes through.
import { beforeEach, describe, expect, it, vi } from "vitest";

const setShopBrandLogo = vi.fn(async (id: string, url: string | null, syncedAt: Date) => ({ id, url, syncedAt }));

vi.mock("./store.server", () => ({
  setShopBrandLogo: (id: string, url: string | null, syncedAt: Date) => setShopBrandLogo(id, url, syncedAt),
}));

const {
  ensureShopBrandLogo,
  fetchShopBrandLogo,
  isUsableLogoUrl,
  SHOP_BRAND_LOGO_AVAILABLE,
  SHOP_BRAND_LOGO_TTL_MS,
  StorefrontLockedError,
} = await import("./shopBrandLogo.server");

const NOW = new Date("2026-11-05T12:00:00Z");

beforeEach(() => {
  setShopBrandLogo.mockClear();
});

describe("isUsableLogoUrl — this value becomes an email img src", () => {
  it("accepts a normal https Shopify CDN URL", () => {
    expect(isUsableLogoUrl("https://cdn.shopify.com/s/files/1/brand/logo.png")).toBe(true);
  });

  // http is rejected because an email client either blocks it or warns on mixed content.
  it("rejects http", () => {
    expect(isUsableLogoUrl("http://cdn.shopify.com/logo.png")).toBe(false);
  });

  it.each([
    "javascript:alert(1)",
    "data:image/png;base64,iVBORw0KGgo=",
    "ftp://example.com/logo.png",
    "//cdn.shopify.com/logo.png",
    "cdn.shopify.com/logo.png",
    "",
    "   ",
  ])("rejects %j", (value) => {
    expect(isUsableLogoUrl(value)).toBe(false);
  });

  // Anything that could break out of the attribute and inject further markup.
  it.each([
    'https://cdn.shopify.com/logo.png" onerror="alert(1)',
    "https://cdn.shopify.com/logo.png' />",
    "https://cdn.shopify.com/lo go.png",
    "https://cdn.shopify.com/logo.png<script>",
  ])("rejects attribute-breaking value %j", (value) => {
    expect(isUsableLogoUrl(value)).toBe(false);
  });

  it("rejects null and undefined", () => {
    expect(isUsableLogoUrl(null)).toBe(false);
    expect(isUsableLogoUrl(undefined)).toBe(false);
  });

  it("rejects an absurdly long URL rather than bloating every email body", () => {
    expect(isUsableLogoUrl(`https://cdn.shopify.com/${"a".repeat(3000)}.png`)).toBe(false);
  });
});

// The logo comes from the STOREFRONT API's shop.brand, read tokenless (verified live
// 2026-12-17: a published store answers it with no token; a store behind its launch password
// answers "Online Store channel is locked"). The Admin API has no brand field at all.
function storefront(body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
}

const STORE = { id: "store_1", domain: "shop.myshopify.com", shopBrandLogoUrl: null, shopBrandLogoSyncedAt: null };

describe("fetchShopBrandLogo — Shopify's brand settings, read from the Storefront API", () => {
  it("is available", () => {
    expect(SHOP_BRAND_LOGO_AVAILABLE).toBe(true);
  });

  it("asks the store's own Storefront endpoint, with no token", async () => {
    const fetchImpl = storefront({ data: { shop: { brand: { logo: { image: { url: "https://cdn.shopify.com/logo.png" } } } } } });

    expect(await fetchShopBrandLogo("shop.myshopify.com", fetchImpl)).toBe("https://cdn.shopify.com/logo.png");
    const [url, init] = (fetchImpl as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toMatch(/^https:\/\/shop\.myshopify\.com\/api\/\d{4}-\d{2}\/graphql\.json$/);
    expect(JSON.stringify(init.headers)).not.toMatch(/Access-Token/i);
  });

  it("falls back to the square logo, and to null when the store set neither", async () => {
    expect(
      await fetchShopBrandLogo("shop.myshopify.com", storefront({ data: { shop: { brand: { logo: null, squareLogo: { image: { url: "https://cdn.shopify.com/sq.png" } } } } } })),
    ).toBe("https://cdn.shopify.com/sq.png");
    expect(await fetchShopBrandLogo("shop.myshopify.com", storefront({ data: { shop: { brand: { logo: null, squareLogo: null } } } }))).toBeNull();
  });

  it("never returns a URL that is not a usable image src", async () => {
    expect(await fetchShopBrandLogo("shop.myshopify.com", storefront({ data: { shop: { brand: { logo: { image: { url: "javascript:alert(1)" } } } } } }))).toBeNull();
  });

  it("tells a password-locked store apart from one with no logo", async () => {
    await expect(
      fetchShopBrandLogo("shop.myshopify.com", storefront({ errors: [{ message: "Online Store channel is locked." }] })),
    ).rejects.toBeInstanceOf(StorefrontLockedError);
  });
});

describe("ensureShopBrandLogo", () => {
  it("fetches and stores the logo when nothing fresh is cached", async () => {
    const result = await ensureShopBrandLogo(STORE, NOW, storefront({ data: { shop: { brand: { logo: { image: { url: "https://cdn.shopify.com/logo.png" } } } } } }));

    expect(result).toBe("https://cdn.shopify.com/logo.png");
    expect(setShopBrandLogo).toHaveBeenCalledWith("store_1", "https://cdn.shopify.com/logo.png", NOW);
  });

  it("uses a fresh cached value without asking Shopify", async () => {
    const fetchImpl = storefront({});
    const result = await ensureShopBrandLogo(
      { ...STORE, shopBrandLogoUrl: "https://cdn.shopify.com/cached.png", shopBrandLogoSyncedAt: new Date(NOW.getTime() - 1000) },
      NOW,
      fetchImpl,
    );

    expect(result).toBe("https://cdn.shopify.com/cached.png");
    expect((fetchImpl as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(0);
  });

  it("keeps a cached logo for a locked store, and waits a day before asking again", async () => {
    const result = await ensureShopBrandLogo(
      { ...STORE, shopBrandLogoUrl: "https://cdn.shopify.com/cached.png", shopBrandLogoSyncedAt: null },
      NOW,
      storefront({ errors: [{ message: "Online Store channel is locked." }] }),
    );

    expect(result).toBe("https://cdn.shopify.com/cached.png");
    expect(setShopBrandLogo).toHaveBeenCalledWith("store_1", "https://cdn.shopify.com/cached.png", NOW);
  });

  it("ignores a cached value that is not a usable image src", async () => {
    const result = await ensureShopBrandLogo(
      { ...STORE, shopBrandLogoUrl: "javascript:alert(1)", shopBrandLogoSyncedAt: new Date(NOW.getTime() - 1000) },
      NOW,
      storefront({}),
    );

    expect(result).toBeNull();
  });
});

describe("ensureShopBrandLogo — failure posture", () => {
  const failing = vi.fn(async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;

  // The sync runs on every /app/* page load. A Shopify hiccup must never surface to the
  // merchant — an email with a text header beats an app that will not open.
  it("never throws, and degrades to the stored value", async () => {
    const url = await ensureShopBrandLogo(
      { ...STORE, shopBrandLogoUrl: "https://cdn.shopify.com/cached.png", shopBrandLogoSyncedAt: new Date(NOW.getTime() - SHOP_BRAND_LOGO_TTL_MS - 1) },
      NOW,
      failing,
    );

    expect(url).toBe("https://cdn.shopify.com/cached.png");
  });

  // Deliberately not persisted on failure, so the next load retries instead of waiting a day.
  it("does not persist anything on a transient failure", async () => {
    await ensureShopBrandLogo(STORE, NOW, failing);

    expect(setShopBrandLogo).not.toHaveBeenCalled();
  });
});
