// Links between screens carry Shopify's parameters and nothing else.
//
// Found in the real admin on Verve Online: Reviews' status=PENDING followed the merchant to
// Requests, where no request has that status, so 55 requests showed as "No requests yet".
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { appContextSearch, SHOPIFY_CONTEXT_PARAMS } from "./appContextSearch";

const EMBEDDED =
  "?admin_theme=admin-next&embedded=1&hmac=abc&host=aG9zdA&id_token=tok&locale=en-PK&session=s1&shop=verveonline.myshopify.com&timestamp=1795733464";

describe("appContextSearch", () => {
  it("keeps every Shopify parameter", () => {
    const kept = new URLSearchParams(appContextSearch(EMBEDDED));
    for (const key of SHOPIFY_CONTEXT_PARAMS) {
      expect(kept.has(key), key).toBe(true);
    }
    expect(kept.get("shop")).toBe("verveonline.myshopify.com");
  });

  it("drops a screen's own filters — the exact case from the admin", () => {
    const result = appContextSearch(`${EMBEDDED}&status=PENDING`);
    expect(result).not.toContain("status=");
    expect(result).toContain("shop=verveonline.myshopify.com");
  });

  it("drops every kind of page state, not only the ones known today", () => {
    const result = appContextSearch("?shop=a.myshopify.com&range=all&review=r1&cursor=c&history=h&type=reward&foo=bar");
    expect(result).toBe("?shop=a.myshopify.com");
  });

  it("returns an empty string, not a bare '?', when nothing is Shopify's", () => {
    expect(appContextSearch("?status=PENDING")).toBe("");
    expect(appContextSearch("")).toBe("");
  });

  it("keeps values exactly, including encoded ones", () => {
    expect(new URLSearchParams(appContextSearch("?host=YWJj%3D%3D")).get("host")).toBe("YWJj==");
  });
});

/** Every .tsx file under a directory. */
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

// The rebuilt screens and the shared pieces they use. Legacy routes are deliberately out of
// scope: they are what live merchants see, and they stay exactly as they shipped.
const REBUILT = [
  "app/components/analytics",
  "app/components/carousel",
  "app/components/dashboard",
  "app/components/email",
  "app/components/products",
  "app/components/questions",
  "app/components/requests",
  "app/components/reviews",
  "app/components/settings",
  "app/components/widgets",
].flatMap(tsxFiles);

describe("no rebuilt screen links with the raw query string", () => {
  it("found the screens", () => {
    expect(REBUILT.length).toBeGreaterThan(15);
  });

  it.each(REBUILT)("%s", (file) => {
    const source = readFileSync(file, "utf8")
      // A screen posting to its own route is not a link, and must keep its own query.
      .replace(/window\.location\.pathname \+ window\.location\.search/g, "");

    const raw = [...source.matchAll(/(?<![\w(])location\.search(?!\))/g)];
    expect(raw.length, `${file} builds a link from location.search; use appContextSearch`).toBe(0);
  });
});
